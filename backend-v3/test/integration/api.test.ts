/**
 * The whole HTTP surface over PGlite: indexed lifecycle → DTO parity with the
 * frontend derivations, a real signed order round-trip, and creator-signed
 * metadata (happy + every rejection path).
 */

import type { FastifyInstance } from "fastify";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApi } from "../../src/app/api.js";
import { ChainSync } from "../../src/application/chain-sync.js";
import { metadataMessage } from "../../src/application/metadata.js";
import { RAY } from "../../src/domain/constants.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import {
  ORDER_TYPES,
  orderDomain,
  ViemOrderSignatureVerifier,
  ViemPersonalSignVerifier,
} from "../../src/infrastructure/chain/verifiers.js";
import { DrizzleUnitOfWork } from "../../src/infrastructure/db/stores/projection-store.js";
import { DisabledFileStore } from "../../src/infrastructure/storage/r2-file-store.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID, EventScript, FakeChainSource, USDC } from "../helpers/fake-chain.js";

const creator = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80"
);
const maker = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
);

const CAMPAIGN = addr(0xc0);
const CREATOR = creator.address.toLowerCase() as `0x${string}`;
const TOKEN = addr(0x70);
const A = addr(0xaa);
const B = addr(0xbb);
/** A contract wallet. It has no key and says itself which signatures it accepts. */
const WALLET = addr(0xca);

const silent = { debug() {}, info() {}, warn() {}, error() {} };

describe("HTTP API", () => {
  let db: DbHandle;
  let close: () => Promise<void>;
  let app: FastifyInstance;
  /** What the wallet says to any signature. Undefined: the network does not answer. */
  let walletsAnswer: string | undefined = "0x";

  beforeAll(async () => {
    ({ db, close } = await createTestDb());

    // index the lifecycle: A 1000 + B 3000 → withdraw 400 (c1) → return 40 → A settles → pool closed
    const s = new EventScript();
    s.nextBlock().emit({ name: "CampaignCreated", campaign: CAMPAIGN, creator: CREATOR, token: TOKEN });
    s.nextBlock()
      .emit({ name: "Deposited", campaign: CAMPAIGN, believer: A, amount: 1000n * USDC })
      .emit({ name: "Deposited", campaign: CAMPAIGN, believer: B, amount: 3000n * USDC });
    s.nextBlock().emit({
      name: "Withdrawn",
      campaign: CAMPAIGN,
      cohortId: 1n,
      amount: 400n * USDC,
      fractionRay: RAY / 10n,
    });
    s.nextBlock().emit({ name: "FundsReturned", campaign: CAMPAIGN, cohortId: 1n, amount: 40n * USDC });
    s.nextBlock()
      .emit({ name: "Settled", campaign: CAMPAIGN, user: A, uptoCohort: 1n })
      .emit({ name: "Refunded", campaign: CAMPAIGN, believer: A, amount: 900n * USDC });
    s.nextBlock().emit({ name: "PoolClosed", campaign: CAMPAIGN });

    const sync = new ChainSync(
      new FakeChainSource(s.events, s.headBlock, addr(0xfa)),
      new DrizzleUnitOfWork(db),
      { chainId: CHAIN_ID, factoryAddress: addr(0xfa), confirmations: 0, blockRange: 10, startBlock: 1n },
      silent
    );
    while ((await sync.runOnce()) !== null) {/* drain */}

    app = createApi({
      db,
      registry: { creatorOf: async () => null },
      orderSignature: new ViemOrderSignatureVerifier(CHAIN_ID, {
        call: async ({ to }: { to: string }) => {
          if (walletsAnswer === undefined) throw new Error("rpc timeout");
          return { data: to === WALLET ? walletsAnswer : undefined };
        },
      } as never),
      personalSign: new ViemPersonalSignVerifier({
        getCode: async () => undefined,
        verifyMessage: async () => false,
      }),
      files: new DisabledFileStore(),
      config: { chainId: CHAIN_ID, tokenDecimals: 6, maxCoverBytes: 1024 * 1024, origins: null, moderators: [] },
      log: silent,
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
    await close();
  });

  it("GET /campaigns matches the frontend's derivations", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v3/campaigns" });
    expect(res.statusCode).toBe(200);
    const { campaigns } = res.json();
    expect(campaigns).toHaveLength(1);
    const c = campaigns[0];
    // pool: 4000 − 400 withdrawn − 900 refunded = 2700; deposited = pool + withdrawn
    expect(c.poolBalance).toBe(2700);
    expect(c.totalWithdrawn).toBe(400);
    expect(c.totalDeposited).toBe(3100);
    expect(c.totalReturned).toBe(40);
    expect(c.lifetimeDeposited).toBe(4000);
    expect(c.status).toBe("returning");
    expect(c.cohortCount).toBe(1);
    expect(c.believers).toBe(2);
    expect(c.creator.address).toBe(CREATOR);
    expect(c).not.toHaveProperty("angel");
    expect(c.poolClosed).toBe(true); // closing is its own flag: the status stays cohort-based
    expect(c.name).toMatch(/^Campaign 0x/); // metadata fallback
    expect(c.depositedWithin).toEqual({ 7: 0, 30: 0, 90: 0 }); // the script happens in June 2025
  });

  it("GET /campaigns/:address serves settle-aware viewer columns", async () => {
    const res = await app.inject({
      method: "GET",
      url: `/api/v3/campaigns/${CAMPAIGN}?account=${B}`,
    });
    expect(res.statusCode).toBe(200);
    const { cohorts } = res.json();
    expect(cohorts).toHaveLength(1);
    // B never settled: view materialises 10% of 3000 = 300 shares
    expect(cohorts[0].yourShares).toBe(300);
    // c1 acc = 0.1/share → B's 300 shares are owed 30 (birth debt 0)
    expect(cohorts[0].yourClaimable).toBe(30);
    expect(cohorts[0].totalShares).toBe(400);
    expect(cohorts[0].returned).toBe(40);
    expect(cohorts[0].formedAt).not.toBe("");
  });

  it("GET /accounts/:address/positions computes refundable + claimable", async () => {
    const res = await app.inject({ method: "GET", url: `/api/v3/accounts/${B}/positions` });
    const { positions, claimed } = res.json();
    expect(claimed).toBe(0);
    expect(positions).toHaveLength(1);
    expect(positions[0].refundable).toBe(2700); // 3000 − 300 converted
    expect(positions[0].totalClaimable).toBe(30);
    expect(positions[0].cohorts).toEqual([{ index: 1, shares: 300, claimable: 30 }]);
  });

  it("GET /campaigns/:address/holders says who has money in it, and what part of all", async () => {
    const holders = (query = "") => app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/holders${query}` });
    const res = await holders();
    expect(res.statusCode).toBe(200);
    // A has taken its 900 back and has 100 shares; B has 2700 in the pool and 300 shares.
    expect(res.json()).toEqual({
      total: 2,
      inPool: 1,
      holders: [
        { account: B, refundable: 2700, shares: 300, claimable: 30, claimed: 0, part: 0.967741 },
        { account: A, refundable: 0, shares: 100, claimable: 10, claimed: 0, part: 0.032258 },
      ],
    });
    const { campaign } = (await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}` })).json();
    expect(campaign.believers).toBe(2);

    expect((await holders("?limit=1")).json()).toMatchObject({ total: 2, holders: [{ account: B }] });
    expect((await holders("?limit=0")).statusCode).toBe(400);
  });

  it("GET activity endpoints return UI-shaped items", async () => {
    const campaign = await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/activity` });
    expect(campaign.json().activity.map((a: { type: string }) => a.type).sort()).toEqual([
      "close", "deposit", "deposit", "refund", "return", "withdraw",
    ]);
    const closed = campaign.json().activity.find((a: { type: string }) => a.type === "close");
    expect(closed).toMatchObject({ actor: CREATOR, amount: 0, campaignAddress: CAMPAIGN });
    const account = await app.inject({ method: "GET", url: `/api/v3/accounts/${A}/activity` });
    expect(account.json().activity.map((a: { type: string }) => a.type).sort()).toEqual([
      "deposit", "refund",
    ]);
  });

  describe("premarket orders", () => {
    const order = {
      maker: maker.address.toLowerCase(),
      isSell: true,
      cohortId: "1",
      shareAmount: "100000000",
      usdcAmount: "120000000",
      nonce: "0",
      deadline: String(Math.floor(Date.now() / 1000) + 3600),
      // The cohort was paid 40 for its 400 shares.
      accRay: String(RAY / 10n),
    };

    const sign = (o: typeof order, campaign = CAMPAIGN) =>
      maker.signTypedData({
        domain: orderDomain(CHAIN_ID, campaign),
        types: ORDER_TYPES,
        primaryType: "Order",
        message: {
          maker: maker.address,
          isSell: o.isSell,
          cohortId: BigInt(o.cohortId),
          shareAmount: BigInt(o.shareAmount),
          usdcAmount: BigInt(o.usdcAmount),
          nonce: BigInt(o.nonce),
          deadline: BigInt(o.deadline),
          accRay: BigInt(o.accRay),
        },
      });

    it("accepts a signed order and serves it in the book", async () => {
      const signature = await sign(order);
      const post = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order, signature },
      });
      expect(post.statusCode).toBe(201);
      const posted = post.json().order;
      expect(posted.side).toBe("ask");
      expect(posted.price).toBeCloseTo(1.2);
      expect(posted.size).toBe(100);
      expect(posted.fill.signature).toBe(signature.toLowerCase());

      const book = await app.inject({
        method: "GET",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders?cohort=1`,
      });
      const body = book.json();
      expect(body.book.asks).toEqual([{ price: 1.2, size: 100 }]);
      expect(body.book.bids).toEqual([]);
      expect(body.orders).toHaveLength(1);
      // Word for word what was signed: with anything else the contract would not accept the signature.
      expect(body.orders[0].fill.order).toEqual(order);
    });

    it("serves the maker what they have on offer, whichever campaign it is in", async () => {
      const ordersOf = async (account: string) =>
        (await app.inject({ method: "GET", url: `/api/v3/accounts/${account}/orders` })).json().orders;

      expect(await ordersOf(maker.address)).toMatchObject([
        { campaignAddress: CAMPAIGN, cohortIndex: 1, side: "ask", price: 1.2, remaining: 100, status: "open" },
      ]);
      expect(await ordersOf(A)).toEqual([]);
    });

    it("has the listed order in the maker's activity only when it is asked for", async () => {
      const url = `/api/v3/accounts/${maker.address}/activity`;
      const activity = async (query = "") => (await app.inject({ method: "GET", url: url + query })).json().activity;

      expect(await activity()).toEqual([]);
      const [listed] = await activity("?include=orders");
      expect(listed).toMatchObject({ type: "order", amount: 120, cohortIndex: 1, campaignAddress: CAMPAIGN });
      expect(listed).not.toHaveProperty("txHash");
    });

    it("takes an order of a contract wallet when the wallet stands by it", async () => {
      const theirs = { ...order, maker: WALLET };
      const submit = () =>
        app.inject({
          method: "POST",
          url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
          payload: { order: theirs, signature: `0x${"AB".repeat(300)}` },
        });

      walletsAnswer = `0xffffffff${"0".repeat(56)}`;
      expect((await submit()).json().error.code).toBe("invalid_signature");

      // Nobody can say now, so it is not called wrong.
      walletsAnswer = undefined;
      const silent = await submit();
      expect([silent.statusCode, silent.json().error.code]).toEqual([503, "chain_unavailable"]);

      walletsAnswer = `0x1626ba7e${"0".repeat(56)}`;
      const taken = await submit();
      expect(taken.statusCode).toBe(201);
      // The contract gets every byte of it.
      expect(taken.json().order.fill.signature).toBe(`0x${"ab".repeat(300)}`);
    });

    it("takes no signature that is half a byte, or a book", async () => {
      for (const signature of ["0x123", "0x", `0x${"ab".repeat(4_097)}`]) {
        const sent = await app.inject({
          method: "POST",
          url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
          payload: { order: { ...order, nonce: "77" }, signature },
        });
        expect(sent.statusCode).toBe(400);
      }
    });

    it("rejects duplicates, foreign signatures, expiry and unknown cohorts", async () => {
      const dup = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order, signature: await sign(order) },
      });
      expect(dup.statusCode).toBe(409);

      const foreign = { ...order, nonce: "1" };
      const wrongSig = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        // signed for a DIFFERENT campaign → domain mismatch → must not verify
        payload: { order: foreign, signature: await sign(foreign, addr(0xdd)) },
      });
      expect(wrongSig.statusCode).toBe(401);

      const expired = { ...order, nonce: "2", deadline: "1000" };
      const late = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order: expired, signature: await sign(expired) },
      });
      expect(late.statusCode).toBe(400);

      const ghostCohort = { ...order, nonce: "3", cohortId: "9" };
      const ghost = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order: ghostCohort, signature: await sign(ghostCohort) },
      });
      expect(ghost.statusCode).toBe(400);

      const unknown = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${addr(0xde)}/orders`,
        payload: { order, signature: await sign(order) },
      });
      expect(unknown.statusCode).toBe(404);
    });

    it("rejects an order from before the last payout, and one that counts a payout it has not seen", async () => {
      const submit = async (accRay: bigint, nonce: string) => {
        const other = { ...order, nonce, accRay: String(accRay) };
        const res = await app.inject({
          method: "POST",
          url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
          payload: { order: other, signature: await sign(other) },
        });
        return [res.statusCode, res.json().error.code];
      };

      expect(await submit(0n, "6")).toEqual([409, "stale_order"]);
      expect(await submit(RAY / 10n + 1n, "7")).toEqual([409, "unknown_payout"]);
    });

    // Without the field there is nothing to end the order with. The signature would not fit either.
    it("rejects an order that does not say what the cohort had been paid", async () => {
      const { accRay: _, ...without } = order;
      const res = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order: without, signature: await sign(order) },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("invalid_request");
    });

    // Cohort 1 has 400 shares, and that never changes.
    it("rejects an order for more shares than the cohort has", async () => {
      const tooBig = { ...order, isSell: false, nonce: "4", shareAmount: "400000001", usdcAmount: "1000000" };
      const res = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order: tooBig, signature: await sign(tooBig) },
      });
      expect(res.statusCode).toBe(400);
      expect(res.json().error.code).toBe("too_many_shares");

      const whole = { ...tooBig, nonce: "5", shareAmount: "400000000" };
      const ok = await app.inject({
        method: "POST",
        url: `/api/v3/campaigns/${CAMPAIGN}/orders`,
        payload: { order: whole, signature: await sign(whole) },
      });
      expect(ok.statusCode).toBe(201);
    });
  });

  // The text signed by clients that predate signed covers. The current one, and everything about
  // covers, is in metadata.test.ts.
  describe("metadata", () => {
    const put = async (fields: { name: string; description: string; issuedAt: string }, signer = creator) => {
      const signature = await signer.signMessage({
        message: metadataMessage({ chainId: CHAIN_ID, campaign: CAMPAIGN, ...fields }),
      });
      return app.inject({
        method: "PUT",
        url: `/api/v3/campaigns/${CAMPAIGN}/metadata`,
        payload: { ...fields, signature },
      });
    };

    it("accepts the creator's signed update and serves it back", async () => {
      const res = await put({
        name: "Aurora Compute",
        description: "Distributed GPU cycles.",
        issuedAt: new Date().toISOString(),
      });
      expect(res.statusCode).toBe(200);

      const get = await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/metadata` });
      expect(get.json().metadata.name).toBe("Aurora Compute");

      // the campaign list picks the stored name up
      const list = await app.inject({ method: "GET", url: "/api/v3/campaigns" });
      expect(list.json().campaigns[0].name).toBe("Aurora Compute");
    });

    it("rejects non-creator signers and stale timestamps", async () => {
      const impostor = await put(
        { name: "Hostile", description: "", issuedAt: new Date().toISOString() },
        maker
      );
      expect(impostor.statusCode).toBe(403);

      const stale = await put({
        name: "Old",
        description: "",
        issuedAt: new Date(Date.now() - 25 * 60 * 60 * 1000).toISOString(),
      });
      expect(stale.statusCode).toBe(401);

      // replay: not newer than the accepted watermark
      const watermark = await put({
        name: "Replay",
        description: "",
        issuedAt: new Date(Date.now() - 60_000).toISOString(),
      });
      expect(watermark.statusCode).toBe(409);
    });
  });

  it("GET /health reports the cursor", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v3/health" });
    expect(res.json()).toEqual({ ok: true, chainId: CHAIN_ID, lastIndexedBlock: "6", coverStorage: false }); // six scripted blocks
  });
});
