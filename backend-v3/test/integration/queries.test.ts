/** What the lists of campaigns and the page of an account are made of, over the real SQL. */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GetAccountOrders } from "../../src/application/orders.js";
import { Queries } from "../../src/application/queries.js";
import { RAY } from "../../src/domain/constants.js";
import type { ActivityType, Address, OrderStatus } from "../../src/domain/types.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import { DrizzleMetadataStore } from "../../src/infrastructure/db/stores/metadata-store.js";
import { DrizzleOrderStore } from "../../src/infrastructure/db/stores/order-store.js";
import { DrizzleProjectionStore } from "../../src/infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../../src/infrastructure/db/stores/query-store.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID, USDC } from "../helpers/fake-chain.js";

const AURORA = addr(0xa0);
const QUARRY = addr(0xb0);
const ANN = addr(0x1);
const BOB = addr(0x2);

const NOW = new Date("2026-12-23T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000);

let db: DbHandle;
let close: () => Promise<void>;
let orders: DrizzleOrderStore;
let projection: DrizzleProjectionStore;
let queries: Queries;
let ids = 0;

const hash = () => `0x${(++ids).toString(16).padStart(64, "0")}` as const;

const act = (campaign: Address, type: ActivityType, actor: Address, amount: bigint, days: number) => {
  const txHash = hash();
  return projection.insertActivity({ id: `${txHash}-0`, campaign, type, actor, amount: amount * USDC, txHash, at: daysAgo(days) });
};

beforeAll(async () => {
  ({ db, close } = await createTestDb());
  orders = new DrizzleOrderStore(db);
  projection = new DrizzleProjectionStore(db);
  queries = new Queries(new DrizzleCampaignQueryStore(db), new DrizzleMetadataStore(db), orders, CHAIN_ID);

  for (const [i, address] of [AURORA, QUARRY].entries()) {
    await projection.upsertCampaign({
      address,
      chainId: CHAIN_ID,
      creator: BOB,
      token: addr(0x70),
      createdAt: daysAgo(200),
      createdBlock: BigInt(i),
      poolTotal: 0n,
      totalShares: 0n,
      globalAccRay: 0n,
      rewardReserves: 0n,
      currentCohort: 0,
      lifetimeDeposited: 0n,
      lifetimeReturned: 0n,
      believers: 0,
      poolClosed: false,
    });
    await projection.upsertCohort({
      campaign: address,
      cohortId: 1,
      fractionRay: RAY,
      totalShares: 100n * USDC,
      accRay: 0n,
      globalAccAtBirthRay: 0n,
      returned: 0n,
      formedAt: daysAgo(150),
      formedBlock: 2n,
      formedTx: hash(),
    });
  }
});

afterAll(() => close());

it("sums the deposits of a week, a month and a quarter, and nothing but deposits", async () => {
  await act(AURORA, "deposit", ANN, 1n, 1);
  await act(AURORA, "deposit", BOB, 10n, 6);
  await act(AURORA, "deposit", ANN, 100n, 20);
  await act(AURORA, "deposit", ANN, 1000n, 60);
  await act(AURORA, "deposit", ANN, 10_000n, 100);
  await act(AURORA, "refund", ANN, 5n, 1);

  const listed = await queries.listCampaigns(NOW);
  const of = (address: Address) => listed.find((c) => c.campaign.address === address)?.depositedWithin;

  expect(of(AURORA)).toEqual({ 7: 11n * USDC, 30: 111n * USDC, 90: 1111n * USDC });
  expect(of(QUARRY)).toEqual({ 7: 0n, 30: 0n, 90: 0n });
});

it("sums what an account has claimed in all campaigns", async () => {
  await act(AURORA, "claim", BOB, 30n, 50);
  await act(QUARRY, "claim", BOB, 4n, 3);
  await act(QUARRY, "claim", ANN, 500n, 3);

  expect(await queries.accountClaimed(BOB)).toBe(34n * USDC);
  expect(await queries.accountClaimed(addr(0x3))).toBe(0n);
});

describe("holders of a campaign", () => {
  const VESPER = addr(0xc0);
  const [WHALE, MINNOW, TRADER, GONE] = [addr(0x11), addr(0x12), addr(0x13), addr(0x14)];

  beforeAll(async () => {
    // One round has taken half of the pool. Whale and Minnow have done nothing since, so their
    // halves are not written down yet; Trader has only shares, bought from Gone.
    await projection.upsertCampaign({
      ...(await projection.getCampaign(AURORA))!,
      address: VESPER,
      poolTotal: 550n * USDC,
      totalShares: 750n * USDC,
      currentCohort: 1,
      believers: 3,
    });
    await projection.upsertCohort({
      campaign: VESPER,
      cohortId: 1,
      fractionRay: RAY / 2n,
      totalShares: 750n * USDC,
      accRay: RAY / 10n,
      globalAccAtBirthRay: 0n,
      returned: 75n * USDC,
      formedAt: daysAgo(9),
      formedBlock: 9n,
      formedTx: hash(),
    });
    const put = (account: Address, poolBalance: bigint, settledUpTo: number) =>
      projection.upsertPosition({ campaign: VESPER, account, poolBalance: poolBalance * USDC, settledUpTo, accruedReward: 0n });
    await put(WHALE, 1000n, 0);
    await put(MINNOW, 100n, 0);
    await put(GONE, 0n, 1);
    const own = { campaign: VESPER, cohortId: 1, rewardDebt: 0n };
    await projection.upsertShare({ ...own, account: GONE, shares: 0n });
    await projection.upsertShare({ ...own, account: TRADER, shares: 200n * USDC });
    await act(VESPER, "claim", MINNOW, 60n, 2);
    await act(QUARRY, "claim", WHALE, 900n, 2); // another campaign
  });

  it("has everybody with money in it, settled or not, and nobody who has left", async () => {
    const { holders } = await queries.holders(VESPER, 20);
    const inUsdc = (h: (typeof holders)[number]) =>
      [h.refundable, h.shares, h.claimable, h.claimed].map((x) => x / USDC);
    expect(holders.map((h) => [h.account, ...inUsdc(h)])).toEqual([
      [WHALE, 500n, 500n, 50n, 0n],
      [TRADER, 0n, 200n, 20n, 0n],
      [MINNOW, 50n, 50n, 5n, 60n],
    ]);
  });

  it("counts all of them, however few were asked for", async () => {
    const { holders, ...rest } = await queries.holders(VESPER, 1);
    expect(holders).toHaveLength(1);
    expect(rest).toEqual({ total: 3, inPool: 2, stake: 1300n * USDC });
  });

  it("is empty in a campaign without money", async () => {
    expect(await queries.holders(AURORA, 20)).toEqual({ holders: [], total: 0, inPool: 0, stake: 0n });
  });

  it("does not know a campaign that nobody has created", async () => {
    await expect(queries.holders(addr(0xdead), 20)).rejects.toMatchObject({ code: "unknown_campaign" });
  });
});

describe("activity of an account", () => {
  const CAROL = addr(0x3);
  const DAN = addr(0x4);

  const trade = (maker: Address, taker: Address, makerIsSeller: boolean, usdc: bigint, days: number) => {
    const txHash = hash();
    return projection.insertTrade({
      id: `${txHash}-0`,
      campaign: QUARRY,
      cohortId: 2,
      orderHash: hash(),
      maker,
      taker,
      shares: 40n * USDC,
      usdc: usdc * USDC,
      makerIsSeller,
      txHash,
      at: daysAgo(days),
    });
  };
  const seenBy = async (account: Address, limit = 50) =>
    (await queries.accountActivity(account, limit)).map((a) => [a.type, a.amount / USDC, a.cohortId]);

  beforeAll(async () => {
    await act(QUARRY, "deposit", CAROL, 100n, 9);
    await trade(CAROL, DAN, true, 46n, 5);
    await act(QUARRY, "refund", CAROL, 60n, 4);
    await trade(CAROL, DAN, false, 7n, 2);
  });

  it("has the shares that it bought and sold among the rest, newest first", async () => {
    expect(await seenBy(CAROL)).toEqual([
      ["buy", 7n, 2],
      ["refund", 60n, undefined],
      ["sell", 46n, 2],
      ["deposit", 100n, undefined],
    ]);
  });

  it("shows the other side of the same trades to the other account", async () => {
    expect(await seenBy(DAN)).toEqual([
      ["sell", 7n, 2],
      ["buy", 46n, 2],
    ]);
  });

  it("keeps to the limit with the newest of both", async () => {
    expect(await seenBy(CAROL, 2)).toEqual([
      ["buy", 7n, 2],
      ["refund", 60n, undefined],
    ]);
  });

  it("does not show trades in the activity of a campaign, which has a list of trades of its own", async () => {
    const types = (await queries.campaignActivity(QUARRY, 200)).map((a) => a.type);
    expect(types).not.toContain("buy");
    expect(types).not.toContain("sell");
  });
});

describe("orders of an account", () => {
  const EVE = addr(0x5);
  let nonce = 0n;
  const place = async (campaign: Address, { maker = EVE, status = "open" as OrderStatus, expired = false, days = 1 } = {}) => {
    const orderHash = hash();
    await orders.insertOrder({
      campaign,
      orderHash,
      maker,
      isSell: true,
      cohortId: 1n,
      shareAmount: 50n * USDC,
      usdcAmount: 55n * USDC,
      nonce: nonce++,
      deadline: BigInt(Math.floor(Date.now() / 1000) + (expired ? -60 : 3600)),
      accRay: 0n,
      signature: "0x00",
      status,
      filledShares: 0n,
      createdAt: daysAgo(days),
    });
    return orderHash;
  };
  let older: string, newer: string, cancelled: string;

  beforeAll(async () => {
    older = await place(AURORA, { days: 5 });
    newer = await place(QUARRY);
    await place(AURORA, { status: "filled", days: 6 });
    cancelled = await place(AURORA, { status: "cancelled", days: 3 });
    await place(AURORA, { expired: true, days: 7 });
    await place(AURORA, { maker: ANN });
  });

  it("are on offer in any campaign, without those that are over", async () => {
    const found = await new GetAccountOrders(orders).execute(EVE);
    expect(found.map((o) => o.orderHash)).toEqual([newer, older]);
  });

  it("are in its activity for those who ask, whatever became of them", async () => {
    await act(AURORA, "deposit", EVE, 80n, 4);
    const all = await queries.accountActivity(EVE, 4, { withOrders: true });

    expect(all.map((a) => [a.id.slice(0, 66), a.type])).toEqual([
      [newer, "order"],
      [cancelled, "order"],
      [expect.any(String), "deposit"],
      [older, "order"],
    ]);
    expect(all[0]).toMatchObject({ campaign: QUARRY, actor: EVE, amount: 55n * USDC, cohortId: 1, at: daysAgo(1) });
    expect(all[0]).not.toHaveProperty("txHash");
  });

  it("are not in its activity for a site that does not know them", async () => {
    expect((await queries.accountActivity(EVE, 50)).map((a) => a.type)).toEqual(["deposit"]);
  });
});
