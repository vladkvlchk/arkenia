/** Updates over HTTP: only the creator's words are there, each of them once, and as they were signed. */

import type { FastifyInstance } from "fastify";
import { verifyMessage } from "viem";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { AUTH_MAX_AGE_MS, AUTH_MAX_AHEAD_MS } from "../../src/application/issued-at.js";
import { updateMessage, UPDATES_PER_DAY } from "../../src/application/updates.js";
import type { Address } from "../../src/domain/types.js";
import { UPDATE_MAX } from "../../src/domain/updates.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import * as t from "../../src/infrastructure/db/schema.js";
import { addCampaign, creator, holder, peopleApi, type Wallet } from "../helpers/api.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID } from "../helpers/fake-chain.js";

const CAMPAIGN = addr(0xc0);
const OTHER_CAMPAIGN = addr(0xc1);
const DAY = 24 * 60 * 60_000;

describe("updates", () => {
  let db: DbHandle;
  let close: () => Promise<void>;
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await addCampaign(db, CAMPAIGN, creator.address);
    await addCampaign(db, OTHER_CAMPAIGN, creator.address);
  });
  afterAll(() => close());
  beforeEach(async () => {
    await db.delete(t.campaignUpdates);
    app = peopleApi(db);
    await app.ready();
  });
  afterEach(() => app.close());

  // ─────────────────────────── helpers ───────────────────────────

  interface Signed {
    campaign: Address;
    body: string;
    issuedAt: string;
  }
  let clock = 0;
  /** Two updates are never signed in the same millisecond. */
  const now = () => new Date(Date.now() - 60_000 + clock++).toISOString();

  /** Signs an update. What is signed can differ from what is sent. */
  async function sign(body: string, sent: Partial<Signed> = {}, wallet: Wallet = creator, signed = {}) {
    const update = { campaign: CAMPAIGN, issuedAt: now(), body, ...sent };
    const message = updateMessage({ ...update, chainId: CHAIN_ID, ...signed });
    return { ...update, signature: await wallet.signer.signMessage({ message }) };
  }
  const send = ({ campaign, ...payload }: Signed & { signature: string }) =>
    app.inject({ method: "POST", url: `/api/v3/campaigns/${campaign}/updates`, payload });
  const post = async (...args: Parameters<typeof sign>) => send(await sign(...args));
  const get = (query = "", campaign = CAMPAIGN) =>
    app.inject({ method: "GET", url: `/api/v3/campaigns/${campaign}/updates${query}` });
  const read = async (query = "", campaign = CAMPAIGN) => (await get(query, campaign)).json();
  const bodies = async (query = "") => (await read(query)).updates.map((u: { body: string }) => u.body);
  const code = (res: { json(): { error: { code: string } } }) => res.json().error.code;

  /** Updates that are there already. */
  const posted = (count: number, ago = 0, signer = creator.address, campaign = CAMPAIGN) =>
    db.insert(t.campaignUpdates).values(
      Array.from({ length: count }, (_, i) => ({
        campaign,
        signer,
        body: `${i + 1}`,
        createdAt: new Date(Date.now() - ago),
        issuedAt: new Date(Date.now() - ago - i),
        message: "…",
        signature: "0x",
      }))
    );

  // ─────────────────────────── the creator's words ───────────────────────────

  it("begins with nothing", async () => {
    expect(await read()).toEqual({ updates: [] });
  });

  it("shows what the creator has signed, with the proof", async () => {
    const signed = await sign("Round 1 is at work.\n\nThe racks are in.");
    const res = await send(signed);
    expect(res.statusCode, res.body).toBe(201);
    const { update } = res.json();
    expect(update).toEqual({
      id: expect.stringMatching(/^\d+$/),
      createdAt: expect.any(String),
      body: "Round 1 is at work.\n\nThe racks are in.",
      proof: {
        message: [
          "Arkenia campaign update",
          `chainId: ${CHAIN_ID}`,
          `campaign: ${CAMPAIGN}`,
          `issuedAt: ${signed.issuedAt}`,
          "",
          "Round 1 is at work.",
          "",
          "The racks are in.",
        ].join("\n"),
        signature: signed.signature,
      },
    });
    expect(Math.abs(Date.now() - Date.parse(update.createdAt))).toBeLessThan(5_000);
    expect(await verifyMessage({ address: creator.address, ...update.proof })).toBe(true);
    expect(await read()).toEqual({ updates: [update] });
    expect(await read("", OTHER_CAMPAIGN)).toEqual({ updates: [] });
  });

  it("does not show what cannot be seen, and proves it all the same", async () => {
    const typed = " Send to \u202Eyxz\u202C  \r\n\r\n\r\n\r\nThanks ";
    const { update } = (await post(typed)).json();
    expect(update.body).toBe("Send to yxz\n\nThanks");
    expect(update.proof.message.endsWith(`\n\n${typed}`)).toBe(true);
    expect(await verifyMessage({ address: creator.address, ...update.proof })).toBe(true);
  });

  it.each([
    ["by somebody else", [{}, holder]],
    ["for another campaign", [{}, creator, { campaign: OTHER_CAMPAIGN }]],
    ["for another chain", [{}, creator, { chainId: 1 }]],
    ["at another time", [{}, creator, { issuedAt: new Date(0).toISOString() }]],
    ["with other words", [{}, creator, { body: "Something else" }]],
  ] as const)("does not take words that were signed %s", async (_, [sent, wallet, signed]) => {
    const res = await post("Hello", sent, wallet, signed);
    expect([res.statusCode, code(res)]).toEqual([403, "not_creator"]);
    expect(await bodies()).toEqual([]);
  });

  it("knows only campaigns that are indexed", async () => {
    const res = await post("Hello", { campaign: addr(0x99) });
    expect([res.statusCode, code(res)]).toEqual([404, "unknown_campaign"]);
    expect((await get("", addr(0x99))).statusCode).toBe(404);
  });

  // A re-org can put the campaign of another creator at the same address.
  it("leaves out what was signed by somebody who is not the creator any more", async () => {
    await posted(1, 0, holder.address);
    await post("Mine");
    expect(await bodies()).toEqual(["Mine"]);
  });

  it("says that it cannot check a signature when the chain does not answer", async () => {
    const offline = peopleApi(db, { personalSign: { verify: () => Promise.reject(new Error("rpc")) } });
    const { campaign, ...payload } = await sign("Hello");
    const res = await offline.inject({ method: "POST", url: `/api/v3/campaigns/${campaign}/updates`, payload });
    expect([res.statusCode, code(res)]).toEqual([503, "chain_unavailable"]);
    await offline.close();
  });

  // ─────────────────────────── the text and the time ───────────────────────────

  it.each([
    ["no words", ""],
    ["nothing to read", " \u200B\n"],
    ["too many characters", "a".repeat(UPDATE_MAX + 1)],
    ["a character that cannot be stored", "a\0b"],
  ])("does not take %s", async (_, body) => {
    const res = await post(body);
    expect([res.statusCode, code(res)]).toEqual([400, "invalid_update"]);
  });

  it("takes as many characters as it says", async () => {
    expect((await post(` ${"a".repeat(UPDATE_MAX)} `)).statusCode).toBe(201);
  });

  it.each([
    ["signed before a long outage", AUTH_MAX_AGE_MS - 60_000, 201],
    ["from a clock running a little ahead", -(AUTH_MAX_AHEAD_MS - 60_000), 201],
    ["older than a day", AUTH_MAX_AGE_MS + 60_000, 401],
    ["from a clock far ahead", -(AUTH_MAX_AHEAD_MS + 60_000), 401],
  ])("knows a signature %s", async (_, age, status) => {
    const res = await post("Hello", { issuedAt: new Date(Date.now() - age).toISOString() });
    expect(res.statusCode).toBe(status);
    if (status !== 201) expect(code(res)).toBe("stale_auth");
  });

  // Whatever else this string could carry would be in the signed text, before the words.
  it("takes nothing but a time as the time", async () => {
    const res = await post("Hello", { issuedAt: `${new Date().toISOString()} (\n\nWords)` });
    expect([res.statusCode, code(res)]).toEqual([400, "invalid_request"]);
  });

  // ─────────────────────────── once ───────────────────────────

  it("stores what is sent again only once", async () => {
    const signed = await sign("Hello");
    const [first, again] = [await send(signed), await send(signed)];
    expect(again.statusCode).toBe(201);
    expect(again.json()).toEqual(first.json());
    // The browser was closed in between, so it was signed again.
    expect((await post("Hello")).json()).toEqual(first.json());
    expect(await bodies()).toEqual(["Hello"]);
  });

  it("stores it once when both arrive at the same time", async () => {
    const signed = await sign("Hello");
    const [first, second] = await Promise.all([send(signed), send(signed)]);
    expect([first!.statusCode, second!.statusCode]).toEqual([201, 201]);
    expect(first!.json()).toEqual(second!.json());
    expect(await bodies()).toEqual(["Hello"]);
  });

  it("does not answer with other words from the same moment", async () => {
    const issuedAt = now();
    await post("Hello", { issuedAt });
    const res = await post("Goodbye", { issuedAt });
    expect([res.statusCode, code(res)]).toEqual([409, "superseded"]);
  });

  it("takes the same words for each campaign of a creator", async () => {
    await post("Hello");
    await post("Hello", { campaign: OTHER_CAMPAIGN });
    expect((await read()).updates).toHaveLength(1);
    expect((await read("", OTHER_CAMPAIGN)).updates).toHaveLength(1);
  });

  it("lets the creator say the same again some other day", async () => {
    await db.insert(t.campaignUpdates).values({
      campaign: CAMPAIGN,
      signer: creator.address,
      body: "Profit is in",
      createdAt: new Date(Date.now() - 2 * DAY),
      issuedAt: new Date(Date.now() - 2 * DAY),
      message: "…",
      signature: "0x",
    });
    await post("Profit is in");
    expect(await bodies()).toEqual(["Profit is in", "Profit is in"]);
  });

  // ─────────────────────────── how many ───────────────────────────

  it("takes only so many a day", async () => {
    await posted(3, 2 * DAY);
    await posted(UPDATES_PER_DAY, 0, creator.address, OTHER_CAMPAIGN);
    await posted(UPDATES_PER_DAY - 1, DAY / 2);
    const last = await sign("The last one");
    expect((await send(last)).statusCode).toBe(201);
    const res = await post("One more");
    expect([res.statusCode, code(res)]).toEqual([429, "too_many_updates"]);
    // It is there already, so this adds nothing.
    expect((await send(last)).statusCode).toBe(201);
  });

  it("takes only so many a day when they arrive at once", async () => {
    await posted(UPDATES_PER_DAY - 1);
    const signed = [await sign("One"), await sign("Two"), await sign("Three")];
    const answers = await Promise.all(signed.map((update) => send(update)));
    expect(answers.map((res) => res.statusCode).sort()).toEqual([201, 429, 429]);
  });

  it("gives the newest first, page by page", async () => {
    await posted(5);
    const first = await read("?limit=2");
    expect(first.updates.map((u: { body: string }) => u.body)).toEqual(["5", "4"]);
    expect(await bodies(`?limit=2&before=${first.next}`)).toEqual(["3", "2"]);
    const last = await read(`?limit=3&before=${first.next}`);
    expect(last.updates).toHaveLength(3);
    expect(last).not.toHaveProperty("next");
  });

  it.each(["?limit=0", "?limit=51", "?before=x", "?before=99999999999999999999"])("does not understand %s", async (query) => {
    expect((await get(query)).statusCode).toBe(400);
  });

  it("checks only so many signatures a minute", async () => {
    const wrong = await sign("Hello", {}, holder);
    for (let i = 0; i < 10; i++) expect((await send(wrong)).statusCode).toBe(403);
    const res = await send(wrong);
    expect([res.statusCode, code(res)]).toEqual([429, "too_many_requests"]);
    expect((await get()).statusCode).toBe(200);
  });
});
