/**
 * Campaign details over HTTP: who may write them, when, and how a cover reaches the public. Every
 * "cannot happen" here has happened to a creator, or would: the API down in the middle of a save,
 * an answer lost on its way back, a campaign younger than the index, storage switched off.
 */

import { createHash } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { verifyMessage } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  AUTH_MAX_AGE_MS,
  AUTH_MAX_AHEAD_MS,
  CoverUploads,
  detailsMessage,
  GetDetailsHistory,
  GetMetadata,
  metadataMessage,
  PutCover,
  PutMetadata,
  VERSIONS_PER_DAY,
} from "../../src/application/metadata.js";
import { GetAccountOrders, GetOrderBook, SubmitOrder } from "../../src/application/orders.js";
import type { FileStore } from "../../src/application/ports.js";
import { Queries } from "../../src/application/queries.js";
import type { Links } from "../../src/domain/links.js";
import type { Address } from "../../src/domain/types.js";
import { ViemOrderSignatureVerifier, ViemPersonalSignVerifier } from "../../src/infrastructure/chain/verifiers.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import * as tables from "../../src/infrastructure/db/schema.js";
import { DrizzleMetadataStore } from "../../src/infrastructure/db/stores/metadata-store.js";
import { DrizzleOrderStore } from "../../src/infrastructure/db/stores/order-store.js";
import { DrizzleProjectionStore } from "../../src/infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../../src/infrastructure/db/stores/query-store.js";
import { buildServer } from "../../src/presentation/http/server.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID } from "../helpers/fake-chain.js";

const creator = privateKeyToAccount("0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80");
const stranger = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const CREATOR = creator.address.toLowerCase() as Address;
const STRANGER = stranger.address.toLowerCase() as Address;

const CAMPAIGN = addr(0xc0);
const MAX_COVER_BYTES = 2048;

/** A file the server accepts as a PNG: the signature bytes, then anything. */
const png = (fill: string) =>
  Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.from(fill)]);
const sha256 = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const COVER = png("a cover");
const OTHER_COVER = png("another cover");

class MemoryFileStore implements FileStore {
  enabled = true;
  failure: Error | null = null;
  readonly files = new Map<string, string>();
  async putCover(campaign: Address, bytes: Buffer, contentType: string): Promise<string> {
    if (this.failure) throw this.failure;
    const url = `https://covers.test/${campaign}-${sha256(bytes).slice(0, 8)}`;
    this.files.set(url, contentType);
    return url;
  }
}

describe("campaign details", () => {
  let db: DbHandle;
  let close: () => Promise<void>;
  let app: FastifyInstance;
  let files: MemoryFileStore;
  let logged: { level: string; code?: string; message?: string }[];
  /** Campaigns on the chain, indexed or not. */
  let onchain: Map<Address, Address>;
  let chainDown: boolean;
  /** Contract wallets: address → the one signature it accepts. */
  let contractWallets: Map<string, string>;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
  });

  afterAll(() => close());

  beforeEach(async () => {
    await db.delete(tables.campaignMetadata);
    await db.delete(tables.campaignMetadataLog);
    await db.delete(tables.campaigns);
    files = new MemoryFileStore();
    logged = [];
    onchain = new Map([[CAMPAIGN, CREATOR]]);
    chainDown = false;
    contractWallets = new Map();

    const campaigns = new DrizzleCampaignQueryStore(db);
    const orders = new DrizzleOrderStore(db);
    const metadata = new DrizzleMetadataStore(db);
    const uploads = new CoverUploads(files, MAX_COVER_BYTES);
    const to = (level: string) => (obj: object | string, message?: string) =>
      void logged.push({ level, ...(typeof obj === "object" ? obj : {}), message });
    const log = { debug: to("debug"), info: to("info"), warn: to("warn"), error: to("error") };
    const answer = <T>(value: T): Promise<T> =>
      chainDown ? Promise.reject(new Error("rpc timeout")) : Promise.resolve(value);

    app = buildServer({
      queries: new Queries(campaigns, metadata, orders, CHAIN_ID),
      submitOrder: new SubmitOrder(campaigns, orders, new ViemOrderSignatureVerifier(CHAIN_ID)),
      getOrderBook: new GetOrderBook(campaigns, orders),
      getAccountOrders: new GetAccountOrders(orders),
      putMetadata: new PutMetadata(
        campaigns,
        { creatorOf: (campaign) => answer(onchain.get(campaign) ?? null) },
        metadata,
        new ViemPersonalSignVerifier({
          getCode: ({ address }: { address: string }) =>
            answer(contractWallets.has(address.toLowerCase()) ? "0x6000" : undefined),
          verifyMessage: ({ address, signature }: { address: string; signature: unknown }) =>
            answer(contractWallets.get(address.toLowerCase()) === signature),
        } as never),
        uploads,
        CHAIN_ID,
        log
      ),
      putCover: new PutCover(metadata, uploads, log),
      getMetadata: new GetMetadata(campaigns, metadata),
      getDetailsHistory: new GetDetailsHistory(campaigns, metadata),
      coverStorage: files.enabled,
      indexerStatus: async () => ({ lastIndexedBlock: null }),
      chainId: CHAIN_ID,
      tokenDecimals: 6,
      maxCoverBytes: MAX_COVER_BYTES,
      corsOrigin: "https://app.test",
      log,
    });
    await app.ready();
  });

  afterEach(() => app.close());

  // ─────────────────────────── helpers ───────────────────────────

  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();

  interface Fields {
    name?: string;
    description?: string;
    links?: Links;
    cover?: string;
    issuedAt?: string;
  }

  async function signed(fields: Fields = {}, signer = creator) {
    const body = {
      name: "Aurora Compute",
      description: "GPU cycles.",
      cover: "keep",
      issuedAt: new Date().toISOString(),
      ...fields,
    };
    const signature = await signer.signMessage({
      message: detailsMessage({ chainId: CHAIN_ID, campaign: CAMPAIGN, ...body }),
    });
    return { ...body, signature };
  }

  const send = (payload: object) =>
    app.inject({ method: "PUT", url: `/api/v3/campaigns/${CAMPAIGN}/metadata`, payload });

  const put = async (fields: Fields = {}, signer = creator) => send(await signed(fields, signer));

  const upload = (bytes: Buffer, contentType = "image/png") =>
    app.inject({
      method: "PUT",
      url: `/api/v3/campaigns/${CAMPAIGN}/cover`,
      headers: { "content-type": contentType },
      payload: bytes,
    });

  const details = async () =>
    (await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/metadata` })).json().metadata;

  const history = async (query = "") =>
    (await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/metadata/history${query}` })).json();

  const code = (res: { json(): { error: { code: string } } }) => res.json().error.code;

  /** What the indexer does once it reaches the campaign's block. */
  const index = (campaignCreator: Address) =>
    new DrizzleProjectionStore(db).upsertCampaign({
      address: CAMPAIGN,
      chainId: CHAIN_ID,
      creator: campaignCreator,
      token: addr(0x70),
      createdAt: new Date(),
      createdBlock: 1n,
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

  // ─────────────────────────── the signed text ───────────────────────────

  describe("the message the creator signs", () => {
    /**
     * The frontend builds this text on its own and its test pins the same literal. One character
     * of difference recovers a different signer, and every save is refused.
     */
    it("is exactly this", () => {
      expect(
        detailsMessage({
          chainId: 84532,
          campaign: "0xABCDEF1234567890ABCDEF1234567890ABCDEF12",
          name: "Aurora Compute",
          description: "Distributed GPU cycles.",
          links: { website: "https://aurora.xyz/", discord: "https://discord.gg/aurora" },
          cover: "sha256:" + "ab".repeat(32),
          issuedAt: "2026-12-02T12:00:00.000Z",
        })
      ).toBe(
        [
          "Arkenia campaign details",
          "chainId: 84532",
          "campaign: 0xabcdef1234567890abcdef1234567890abcdef12",
          "name: Aurora Compute",
          "website: https://aurora.xyz/",
          "x: none",
          "discord: https://discord.gg/aurora",
          "description: Distributed GPU cycles.",
          "cover: sha256:abababababababababababababababababababababababababababababababab",
          "issuedAt: 2026-12-02T12:00:00.000Z",
        ].join("\n")
      );
    });

    it("cannot be reused with other text, another cover or another time", async () => {
      const body = await signed({ links: { x: "https://x.com/aurora" }, cover: `sha256:${sha256(COVER)}` });

      for (const change of [
        { name: "Hostile" },
        { description: "Hostile." },
        { links: { x: "https://x.com/hostile" } },
        { links: { x: "https://x.com/aurora", website: "https://hostile.xyz/" } },
        { links: {} },
        { links: undefined },
        { cover: `sha256:${sha256(OTHER_COVER)}` },
        { cover: "none" },
        { issuedAt: ago(1000) },
      ]) {
        const res = await send({ ...body, ...change });
        expect([res.statusCode, code(res)]).toEqual([403, "not_creator"]);
      }
    });

    it("is not interchangeable with the older text that had no cover line", async () => {
      const { cover, ...withoutCover } = await signed();
      expect(code(await send(withoutCover))).toBe("not_creator");

      const fields = { name: "Aurora", description: "", issuedAt: new Date().toISOString() };
      const signature = await creator.signMessage({
        message: metadataMessage({ chainId: CHAIN_ID, campaign: CAMPAIGN, ...fields }),
      });
      expect(code(await send({ ...fields, signature, cover }))).toBe("not_creator");
    });

    // "Aurora\ndescription: x" as a name would sign the same text as "Aurora" with that description.
    it("refuses a name with a line break", async () => {
      const res = await put({ name: "Aurora\ndescription: x" });
      expect([res.statusCode, code(res)]).toEqual([400, "invalid_metadata"]);
    });

    it("refuses a character the database cannot store", async () => {
      expect(code(await put({ name: "Aur\0ora" }))).toBe("invalid_metadata");
      expect(code(await put({ description: "GPU\0cycles" }))).toBe("invalid_metadata");
    });

    it("refuses a cover line it does not understand", async () => {
      for (const cover of ["", "sha256:abc", `sha256:${"AB".repeat(32)}`, "https://x.test/a.png"]) {
        expect(code(await put({ cover }))).toBe("invalid_metadata");
      }
    });
  });

  // ─────────────────────────── links ───────────────────────────

  describe("the links", () => {
    const links = {
      website: "https://aurora.xyz/",
      x: "https://x.com/aurora",
      discord: "https://discord.gg/aurora",
    };

    it("are published with the words", async () => {
      expect((await put({ links })).json().metadata.links).toEqual(links);
      expect((await details()).links).toEqual(links);
    });

    // An answer without `links` is what a client takes for a server that does not know them.
    it("are there for a client to see when there are none", async () => {
      expect((await details()).links).toEqual({});
      await put();
      expect((await details()).links).toEqual({});
    });

    it("are exactly those that were signed: one that is left out is removed", async () => {
      await put({ links });
      await put({ links: { x: "https://x.com/borealis" } });
      expect((await details()).links).toEqual({ x: "https://x.com/borealis" });
      await put({ links: {} });
      expect((await details()).links).toEqual({});
    });

    it("stay when a client that does not know them changes the words", async () => {
      await put({ links });
      expect((await put({ name: "Borealis" })).json().metadata).toMatchObject({ name: "Borealis", links });
    });

    it("must be addresses of the right kind", async () => {
      for (const wrong of [
        { website: "javascript:alert(1)" },
        { x: "https://evil.com/aurora" },
        { discord: "https://x.com/aurora" },
        { website: "" },
      ]) {
        const res = await put({ links: wrong });
        expect([res.statusCode, code(res)]).toEqual([400, "invalid_metadata"]);
      }
      expect((await put({ links: { telegram: "https://t.me/aurora" } as never })).statusCode).toBe(400);
    });

    it("tell one version from another that is stamped with the same time", async () => {
      const issuedAt = new Date().toISOString();
      const body = await signed({ issuedAt, links });
      await send(body);
      expect((await send(body)).statusCode).toBe(200);
      expect(code(await put({ issuedAt, links: { ...links, x: undefined } }))).toBe("superseded");
      expect(code(await put({ issuedAt, links: { ...links, x: "https://x.com/borealis" } }))).toBe("superseded");
    });

    it("are in the history, before and after", async () => {
      await put({ links: { x: links.x } });
      await put({ links });

      const { history: changes } = await history();
      expect(changes).toMatchObject([
        { changed: ["website", "discord"], before: { links: { x: links.x } }, after: { links } },
        { changed: ["name", "description", "x"], before: null, after: { links: { x: links.x } } },
      ]);
    });
  });

  // ─────────────────────────── before the index knows the campaign ───────────────────────────

  describe("a campaign the indexer has not reached", () => {
    it("takes its name from the first second", async () => {
      expect((await put()).statusCode).toBe(200);
      expect(await details()).toMatchObject({ name: "Aurora Compute", description: "GPU cycles." });
    });

    it("keeps that name once it is indexed", async () => {
      await put();
      await index(CREATOR);

      const { campaigns } = (await app.inject({ method: "GET", url: "/api/v3/campaigns" })).json();
      expect(campaigns[0].name).toBe("Aurora Compute");
    });

    it("is refused when our factory did not create it", async () => {
      onchain.clear();
      const res = await put();
      expect([res.statusCode, code(res)]).toEqual([404, "unknown_campaign"]);
    });

    // A person retries a 503. They would not retry "unknown campaign" or "wrong signature".
    it("says the chain is unreachable rather than that the campaign does not exist", async () => {
      chainDown = true;
      const res = await put();

      expect([res.statusCode, code(res)]).toEqual([503, "chain_unavailable"]);
      expect(logged).toMatchObject([{ code: "chain_unavailable" }]);
    });

    it("needs no chain at all once it is indexed", async () => {
      await index(CREATOR);
      chainDown = true;
      expect((await put()).statusCode).toBe(200);
    });

    /**
     * The details were accepted before the block was final. If that block is dropped, the next
     * campaign the factory creates gets the same address, and possibly a different creator.
     */
    it("loses its details if a re-org gives its address to another creator", async () => {
      await put({ name: "Aurora Compute", issuedAt: new Date(Date.now() + 5 * 60_000).toISOString() });
      onchain.set(CAMPAIGN, STRANGER);
      await index(STRANGER);

      expect((await details()).name).toMatch(/^Campaign 0x/);
      const { campaigns } = (await app.inject({ method: "GET", url: "/api/v3/campaigns" })).json();
      expect(campaigns[0].name).toMatch(/^Campaign 0x/);

      // …and the new creator is not held back by the timestamp of a version that was never theirs.
      expect((await put({ name: "Meridian" }, stranger)).statusCode).toBe(200);
      expect((await details()).name).toBe("Meridian");
    });
  });

  // ─────────────────────────── repeats and order ───────────────────────────

  describe("repeats and order", () => {
    it("answers a repeat of the same signed request as if it were the first", async () => {
      const body = await signed({ cover: `sha256:${sha256(COVER)}` });
      const first = await send(body);
      const repeat = await send(body);

      expect(repeat.statusCode).toBe(200);
      expect(repeat.json()).toEqual(first.json());
    });

    it("still answers a repeat after the cover has arrived", async () => {
      const body = await signed({ cover: `sha256:${sha256(COVER)}` });
      await send(body);
      await upload(COVER);

      const repeat = await send(body);
      expect(repeat.statusCode).toBe(200);
      expect(repeat.json().metadata).toMatchObject({ coverPending: false, coverUrl: expect.any(String) });
    });

    it("refuses an older version", async () => {
      await put({ name: "Second" });
      const res = await put({ name: "First", issuedAt: ago(60_000) });

      expect([res.statusCode, code(res)]).toEqual([409, "superseded"]);
      expect((await details()).name).toBe("Second");
    });

    it("refuses different details stamped with the same time", async () => {
      const issuedAt = new Date().toISOString();
      await put({ name: "First", issuedAt });
      expect(code(await put({ name: "Second", issuedAt }))).toBe("superseded");
    });

    it("refuses another cover stamped with the same time", async () => {
      const issuedAt = new Date().toISOString();
      await put({ issuedAt, cover: `sha256:${sha256(COVER)}` });
      expect(code(await put({ issuedAt, cover: `sha256:${sha256(OTHER_COVER)}` }))).toBe("superseded");
      expect(code(await put({ issuedAt, cover: "none" }))).toBe("superseded");
    });

    // Both pass the check that reads the stored version; only one may be written over it.
    it("ends with the newer of two versions that arrive together", async () => {
      const older = await signed({ name: "Older", issuedAt: ago(2000) });
      const newer = await signed({ name: "Newer", issuedAt: ago(1000) });

      await Promise.all([send(newer), send(older)]);
      expect((await details()).name).toBe("Newer");

      const store = new DrizzleMetadataStore(db);
      const current = (await store.get(CAMPAIGN))!;
      const late = { ...current, name: "Late", issuedAt: new Date(current.issuedAt.getTime() - 1) };
      expect(await store.put(late, { message: "m", signature: "0x1" })).toBe(false);
      expect((await details()).name).toBe("Newer");
    });

    it("tells a client the time it has to sign after", async () => {
      const issuedAt = ago(5000);
      await put({ issuedAt });
      expect((await details()).issuedAt).toBe(issuedAt);
    });
  });

  // ─────────────────────────── the signature's age ───────────────────────────

  describe("the age of a signature", () => {
    it.each([
      ["signed just now", 0],
      ["signed before a long outage", AUTH_MAX_AGE_MS - 60_000],
      ["from a clock running a little ahead", -(AUTH_MAX_AHEAD_MS - 60_000)],
    ])("accepts one %s", async (_, age) => {
      expect((await put({ issuedAt: ago(age) })).statusCode).toBe(200);
    });

    it.each([
      ["older than a day", AUTH_MAX_AGE_MS + 60_000],
      ["from a clock far ahead", -(AUTH_MAX_AHEAD_MS + 60_000)],
    ])("refuses one %s", async (_, age) => {
      const res = await put({ issuedAt: ago(age) });
      expect([res.statusCode, code(res)]).toEqual([401, "stale_auth"]);
    });

    it("can be stamped right even by a client whose clock is wrong", async () => {
      const res = await app.inject({ method: "GET", url: `/api/v3/campaigns/${CAMPAIGN}/metadata` });
      const serverTime = new Date(res.json().serverTime).getTime();
      expect(Math.abs(Date.now() - serverTime)).toBeLessThan(5000);
    });

    it("refuses a time it cannot read", async () => {
      expect(code(await put({ issuedAt: "yesterday" }))).toBe("stale_auth");
    });
  });

  // ─────────────────────────── who signed ───────────────────────────

  describe("the signer", () => {
    it("must be the campaign's creator", async () => {
      const res = await put({}, stranger);
      expect([res.statusCode, code(res)]).toEqual([403, "not_creator"]);
    });

    it("may be a contract wallet, whose signature only its own code can judge", async () => {
      const wallet = addr(0x5afe);
      onchain.set(CAMPAIGN, wallet);
      contractWallets.set(wallet, "0xc0ffee");

      expect((await send({ ...(await signed()), signature: "0xc0ffee" })).statusCode).toBe(200);
      expect(code(await send({ ...(await signed({ name: "Other" })), signature: "0xbad0" }))).toBe("not_creator");
    });

    it("is not called wrong while the chain cannot be asked", async () => {
      await index(addr(0x5afe));
      chainDown = true;
      expect(code(await put())).toBe("chain_unavailable");
    });
  });

  // ─────────────────────────── covers ───────────────────────────

  describe("the cover", () => {
    const chosen = { cover: `sha256:${sha256(COVER)}` };

    it("is published when its bytes arrive, after the text", async () => {
      const text = await put(chosen);
      expect(text.json().metadata).toMatchObject({ name: "Aurora Compute", coverPending: true });
      expect(text.json().metadata.coverUrl).toBeUndefined();

      const image = await upload(COVER);
      expect(image.statusCode).toBe(200);
      expect(image.json().metadata).toMatchObject({ coverPending: false, coverUrl: expect.stringContaining("covers.test") });
      expect(await details()).toMatchObject({ name: "Aurora Compute", coverPending: false, coverUrl: expect.any(String) });
    });

    it("must be the image the creator signed", async () => {
      await put(chosen);
      const res = await upload(OTHER_COVER);

      expect([res.statusCode, code(res)]).toEqual([409, "cover_mismatch"]);
      expect(files.files.size).toBe(0);
    });

    it("is refused when the creator signed none", async () => {
      expect(code(await upload(COVER))).toBe("cover_mismatch");
      await put();
      expect(code(await upload(COVER))).toBe("cover_mismatch");
    });

    /** The bug this design exists for: storage was off, and the image was thrown away for good. */
    it("survives a storage outage: the same image is accepted later, with no new signature", async () => {
      await put(chosen);
      files.enabled = false;
      const off = await upload(COVER);
      expect([off.statusCode, code(off)]).toEqual([503, "storage_unconfigured"]);

      files.enabled = true;
      files.failure = new Error("R2 says 500");
      const broken = await upload(COVER);
      expect([broken.statusCode, code(broken)]).toEqual([503, "storage_unavailable"]);
      expect(logged.filter((l) => l.level === "error")).toMatchObject([{ code: "storage_unavailable" }]);
      expect(await details()).toMatchObject({ name: "Aurora Compute", coverPending: true });

      files.failure = null;
      expect((await upload(COVER)).statusCode).toBe(200);
      expect((await details()).coverUrl).toBeDefined();
    });

    it("may be sent twice: the answer to the first upload was lost", async () => {
      await put(chosen);
      const first = await upload(COVER);
      const repeat = await upload(COVER);

      expect(repeat.statusCode).toBe(200);
      expect(repeat.json()).toEqual(first.json());
    });

    it("may be sent by two tabs at once", async () => {
      await put(chosen);
      const answers = await Promise.all([upload(COVER), upload(COVER)]);
      expect(answers.map((a) => a.statusCode)).toEqual([200, 200]);
    });

    it("stays up until its replacement has arrived", async () => {
      await put(chosen);
      const before = (await upload(COVER)).json().metadata.coverUrl;

      await put({ cover: `sha256:${sha256(OTHER_COVER)}` });
      expect(await details()).toMatchObject({ coverUrl: before, coverPending: true });

      await upload(OTHER_COVER);
      const after = await details();
      expect(after.coverPending).toBe(false);
      expect(after.coverUrl).not.toBe(before);
    });

    it("needs no second upload when the creator signs the same image again", async () => {
      await put(chosen);
      await upload(COVER);
      const again = await put({ ...chosen, name: "Renamed" });
      expect(again.json().metadata).toMatchObject({ name: "Renamed", coverPending: false, coverUrl: expect.any(String) });
    });

    it("is kept or removed as the creator signed", async () => {
      await put(chosen);
      await upload(COVER);

      expect((await put({ name: "Renamed", cover: "keep" })).json().metadata.coverUrl).toBeDefined();
      expect((await put({ cover: "none" })).json().metadata.coverUrl).toBeUndefined();
      // Removed means removed: the old bytes cannot bring it back.
      expect(code(await upload(COVER))).toBe("cover_mismatch");
    });

    it("stays expected when only the text changes before it has arrived", async () => {
      await put(chosen);
      await put({ name: "Renamed", cover: "keep" });
      expect((await upload(COVER)).json().metadata).toMatchObject({ name: "Renamed", coverPending: false });
    });

    it("must be an image, whatever the request claims", async () => {
      const script = Buffer.from("<script>alert(1)</script>");
      await put({ cover: `sha256:${sha256(script)}` });
      const res = await upload(script, "image/png");
      expect([res.statusCode, code(res)]).toEqual([415, "unsupported_cover_type"]);
    });

    it("is stored under its real type, not the claimed one", async () => {
      await put(chosen);
      await upload(COVER, "image/gif");
      expect([...files.files.values()]).toEqual(["image/png"]);
    });

    it("has a size limit", async () => {
      const slightly = png("x".repeat(MAX_COVER_BYTES));
      await put({ cover: `sha256:${sha256(slightly)}` });
      expect((await upload(slightly)).statusCode).toBe(413);
      expect((await upload(png("x".repeat(MAX_COVER_BYTES * 4)))).statusCode).toBe(413);
    });
  });

  // ─────────────────────────── older clients ───────────────────────────

  describe("a client that predates signed covers", () => {
    async function multipart(issuedAt = new Date().toISOString()) {
      const fields = { name: "Aurora Compute", description: "GPU cycles.", issuedAt };
      const signature = await creator.signMessage({
        message: metadataMessage({ chainId: CHAIN_ID, campaign: CAMPAIGN, ...fields }),
      });
      const form = new FormData();
      for (const [key, value] of Object.entries({ ...fields, signature })) form.set(key, value);
      form.set("cover", new Blob([COVER], { type: "image/png" }), "cover.png");
      const request = new Request("http://test", { method: "PUT", body: form });
      return app.inject({
        method: "PUT",
        url: `/api/v3/campaigns/${CAMPAIGN}/metadata`,
        headers: { "content-type": request.headers.get("content-type")! },
        payload: Buffer.from(await request.arrayBuffer()),
      });
    }

    it("can still send text and image in one request", async () => {
      const res = await multipart();
      expect(res.statusCode).toBe(200);
      expect(await details()).toMatchObject({ name: "Aurora Compute", coverUrl: expect.any(String), coverPending: false });
    });

    it("saves nothing when the image cannot be stored, so it can retry without it", async () => {
      files.enabled = false;
      expect(code(await multipart())).toBe("storage_unconfigured");
      expect((await details()).name).toMatch(/^Campaign 0x/);
    });
  });

  // ─────────────────────────── the log ───────────────────────────

  /**
   * Believers put money in because of these words. If the words change afterwards, everyone must be
   * able to see when, and what they said before.
   */
  describe("the log of changes", () => {
    const image = { cover: `sha256:${sha256(COVER)}` };
    const otherImage = { cover: `sha256:${sha256(OTHER_COVER)}` };
    const loggedLines = async () => (await db.select().from(tables.campaignMetadataLog)).length;

    it("is empty until something is published", async () => {
      expect(await history()).toEqual({ history: [], complete: true });
    });

    it("says what each version changed, newest first", async () => {
      await put({ name: "Aurora", description: "Old words." });
      await put({ name: "Aurora", description: "New words." });
      await put({ name: "Borealis", description: "New words." });

      const { history: changes, complete } = await history();
      expect(complete).toBe(true);
      expect(changes).toMatchObject([
        { changed: ["name"], before: { name: "Aurora" }, after: { name: "Borealis", description: "New words." } },
        { changed: ["description"], before: { description: "Old words." }, after: { description: "New words." } },
        { changed: ["name", "description"], before: null, after: { name: "Aurora", description: "Old words." } },
      ]);
      expect(changes.every((c: { signer: string }) => c.signer === CREATOR)).toBe(true);
    });

    it("carries the proof: the very text that was signed, and the signature", async () => {
      const body = await signed(image);
      await send(body);

      const [change] = (await history()).history;
      expect(change.proof.message).toBe(
        detailsMessage({ chainId: CHAIN_ID, campaign: CAMPAIGN, ...body })
      );
      expect(await verifyMessage({ address: CREATOR, ...change.proof })).toBe(true);
    });

    it("shows a text and the cover that followed it as one change", async () => {
      await put(image);
      expect((await history()).history).toMatchObject([{ changed: ["name", "description"] }]);

      await upload(COVER);
      const { history: changes } = await history();
      expect(changes).toMatchObject([
        { changed: ["name", "description", "cover"], before: null, after: { coverUrl: expect.any(String) } },
      ]);
      expect(changes[0].proof).toBeDefined();
    });

    it("shows a cover that is replaced, and one that is removed", async () => {
      await put(image);
      const first = (await upload(COVER)).json().metadata.coverUrl;
      await put(otherImage);
      const second = (await upload(OTHER_COVER)).json().metadata.coverUrl;
      await put({ cover: "none" });

      const { history: changes } = await history();
      expect(changes[0]).toMatchObject({ changed: ["cover"], before: { coverUrl: second } });
      expect(changes[0].after.coverUrl).toBeUndefined();
      expect(changes[1]).toMatchObject({ changed: ["cover"], before: { coverUrl: first }, after: { coverUrl: second } });
    });

    it("keeps a version that changed nothing anyone can see: it was signed all the same", async () => {
      await put();
      await put();
      expect((await history()).history).toMatchObject([{ changed: [] }, { changed: ["name", "description"] }]);
    });

    it("gets no line from a repeat or from a refused request", async () => {
      const body = await signed(image);
      await send(body);
      await upload(COVER);
      expect(await loggedLines()).toBe(2);

      await send(body);
      await upload(COVER);
      await upload(OTHER_COVER);
      await put({ name: "Older", issuedAt: ago(60_000) });
      await put({ name: "Not mine" }, stranger);
      await put({ name: "" });
      expect(await loggedLines()).toBe(2);
    });

    // A change without its line would be a change that nobody can ever see.
    it("is written together with the change, or neither is", async () => {
      await put({ name: "Before" });
      const store = new DrizzleMetadataStore(db);
      const current = (await store.get(CAMPAIGN))!;
      const next = { ...current, name: "After", issuedAt: new Date(current.issuedAt.getTime() + 1) };

      const unstorable = "\0";
      await expect(store.put(next, { message: unstorable, signature: "0x1" })).rejects.toThrow();
      expect((await details()).name).toBe("Before");
      expect(await loggedLines()).toBe(1);
    });

    it("shows nothing that a re-org made somebody else's", async () => {
      await put({ name: "Aurora Compute" });
      onchain.set(CAMPAIGN, STRANGER);
      await index(STRANGER);
      expect((await history()).history).toEqual([]);

      await put({ name: "Meridian" }, stranger);
      expect((await history()).history).toMatchObject([
        { before: null, after: { name: "Meridian" }, signer: STRANGER },
      ]);
    });

    it("says so when there is more than it shows", async () => {
      for (const name of ["One", "Two", "Three"]) await put({ name });

      const { history: changes, complete } = await history("?limit=2");
      expect(complete).toBe(false);
      expect(changes).toMatchObject([
        { before: { name: "Two" }, after: { name: "Three" } },
        { before: { name: "One" }, after: { name: "Two" } },
      ]);
      expect((await history("?limit=3")).complete).toBe(true);
    });

    /** Every version is kept for good and costs nothing to sign: a script must not fill the disk. */
    it("takes a limited number of versions a day", async () => {
      const last = await signed({ name: "Last" });
      const at = new Date();
      const line = { campaign: CAMPAIGN, at, issuedAt: at, name: "n", description: "", message: "m", signature: "0x1" };
      const lines = (n: number, change: object = {}) =>
        db.insert(tables.campaignMetadataLog).values(Array.from({ length: n }, () => ({ ...line, ...change })));

      await lines(VERSIONS_PER_DAY, { campaign: addr(0xc1) }); // another campaign's
      await lines(VERSIONS_PER_DAY, { at: new Date(at.getTime() - 25 * 60 * 60 * 1000) }); // older than a day
      await lines(VERSIONS_PER_DAY, { message: null, signature: null }); // covers that arrived
      await lines(VERSIONS_PER_DAY - 1);
      expect((await send(last)).statusCode).toBe(200);

      const refused = await put({ name: "One too many" });
      expect([refused.statusCode, code(refused)]).toEqual([429, "too_many_changes"]);
      expect((await details()).name).toBe("Last");

      expect((await send(last)).statusCode).toBe(200); // a repeat is not a new version
    });

    it("has a counterpart for whoever runs the server: what was changed, and what was refused", async () => {
      await put(image);
      await upload(COVER);
      await put({ name: "Not mine" }, stranger);
      await upload(OTHER_COVER);
      await details();

      expect(logged).toMatchObject([
        {
          level: "info",
          message: "campaign details changed",
          campaign: CAMPAIGN,
          signer: CREATOR,
          changed: ["name", "description"],
          awaitsCover: true,
        },
        { level: "info", message: "campaign cover changed", campaign: CAMPAIGN, digest: sha256(COVER) },
        { level: "warn", code: "not_creator", method: "PUT" },
        { level: "warn", code: "cover_mismatch", method: "PUT" },
      ]);
    });
  });

  // ─────────────────────────── transport ───────────────────────────

  it("lets a browser remember that uploads are allowed", async () => {
    const res = await app.inject({
      method: "OPTIONS",
      url: `/api/v3/campaigns/${CAMPAIGN}/cover`,
      headers: {
        origin: "https://app.test",
        "access-control-request-method": "PUT",
        "access-control-request-headers": "content-type",
      },
    });
    expect(res.statusCode).toBe(204);
    expect(res.headers["access-control-allow-origin"]).toBe("https://app.test");
    expect(res.headers["access-control-allow-methods"]).toContain("PUT");
    expect(Number(res.headers["access-control-max-age"])).toBeGreaterThan(3600);
  });

  it("reports in /health whether covers have somewhere to go", async () => {
    const res = await app.inject({ method: "GET", url: "/api/v3/health" });
    expect(res.json()).toMatchObject({ coverStorage: true });
  });
});
