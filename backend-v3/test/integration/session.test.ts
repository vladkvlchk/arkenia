/** Signing in: which messages count, for how long, and that each of them counts once. */

import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { SESSION_MS, SIGN_IN_WINDOW_MS } from "../../src/application/sessions.js";
import type { PersonalSignVerifier } from "../../src/application/ports.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import * as t from "../../src/infrastructure/db/schema.js";
import { addCampaign, creator, holder, moderator, peopleApi, signInMessage, stranger } from "../helpers/api.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID } from "../helpers/fake-chain.js";

const CAMPAIGN = addr(0xc0);

describe("signing in", () => {
  let db: DbHandle;
  let close: () => Promise<void>;
  let app: FastifyInstance;

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await addCampaign(db, CAMPAIGN, creator.address);
  });
  afterAll(() => close());

  beforeEach(async () => {
    await db.delete(t.sessions);
    await db.delete(t.comments);
    app = peopleApi(db);
    await app.ready();
  });
  afterEach(async () => {
    vi.useRealTimers();
    await app.close();
  });

  const send = (message: string, signature: string, from = "203.0.113.1") =>
    app.inject({
      method: "POST",
      url: "/api/v3/session",
      headers: { "x-forwarded-for": from },
      payload: { message, signature },
    });

  const signIn = async (fields: Parameters<typeof signInMessage>[1] = {}, by = holder) => {
    const message = signInMessage(holder, fields);
    return send(message, await by.signer.signMessage({ message }));
  };

  const write = (token: string) =>
    app.inject({
      method: "POST",
      url: `/api/v3/campaigns/${CAMPAIGN}/comments`,
      headers: { authorization: `Bearer ${token}` },
      payload: { body: "Hello" },
    });

  const code = (res: { json(): { error: { code: string } } }) => res.json().error.code;
  const from = (ms: number) => new Date(Date.now() + ms);

  it("gives a token that says who writes", async () => {
    const res = await signIn();
    expect(res.statusCode).toBe(201);
    const { token, account, expiresAt } = res.json();
    expect(account).toBe(holder.address);
    expect(Date.parse(expiresAt)).toBeGreaterThan(Date.now() + SESSION_MS - 60_000);

    const written = await write(token);
    expect(written.statusCode).toBe(201);
    expect(written.json().comment.author).toBe(holder.address);
  });

  it("tells a moderator that they are one", async () => {
    expect((await signIn()).json().moderator).toBe(false);
    const message = signInMessage(moderator);
    expect((await send(message, await moderator.signer.signMessage({ message }))).json().moderator).toBe(true);
  });

  it("keeps no token that somebody could take from the database", async () => {
    const { token } = (await signIn()).json();
    const [row] = await db.select().from(t.sessions);
    expect(JSON.stringify(row)).not.toContain(token);
  });

  it("does not believe a token that it did not give", async () => {
    await signIn();
    for (const token of ["", "nonsense", (await db.select().from(t.sessions))[0]!.tokenHash]) {
      const res = await write(token);
      expect([res.statusCode, code(res)]).toEqual([401, "signed_out"]);
    }
  });

  it("ends a session after 30 days", async () => {
    const { token } = (await signIn()).json();
    vi.useFakeTimers({ toFake: ["Date"], now: from(SESSION_MS - 60_000) });
    expect((await write(token)).statusCode).toBe(201);
    vi.setSystemTime(from(120_000));
    expect(code(await write(token))).toBe("signed_out");
  });

  it("signs out one browser, and not the others", async () => {
    const [one, other] = [(await signIn()).json().token, (await signIn()).json().token];
    const out = await app.inject({
      method: "DELETE",
      url: "/api/v3/session",
      headers: { authorization: `Bearer ${one}` },
    });
    expect(out.json()).toEqual({ signedOut: true });
    expect(code(await write(one))).toBe("signed_out");
    expect((await write(other)).statusCode).toBe(201);
  });

  it("takes a message once, even after signing out", async () => {
    const message = signInMessage(holder);
    const signature = await holder.signer.signMessage({ message });
    const { token } = (await send(message, signature)).json();
    expect(code(await send(message, signature))).toBe("stale_auth");

    await app.inject({ method: "DELETE", url: "/api/v3/session", headers: { authorization: `Bearer ${token}` } });
    await signIn(); // this also forgets old sessions
    expect(code(await send(message, signature))).toBe("stale_auth");
  });

  it("forgets a session when its message is too old to be used again", async () => {
    await signIn();
    vi.useFakeTimers({ toFake: ["Date"], now: from(SESSION_MS + 2 * SIGN_IN_WINDOW_MS + 60_000) });
    await signIn();
    expect(await db.select().from(t.sessions)).toHaveLength(1);
  });

  it.each([
    ["was signed for another site", { domain: "evil.test" }, "invalid_sign_in"],
    ["was signed for another network", { chainId: CHAIN_ID + 1 }, "invalid_sign_in"],
    ["says more than we read", { expirationTime: new Date() }, "invalid_sign_in"],
    ["is too old", { issuedAt: from(-SIGN_IN_WINDOW_MS - 60_000) }, "stale_auth"],
    ["is from the future", { issuedAt: from(SIGN_IN_WINDOW_MS + 60_000) }, "stale_auth"],
  ])("refuses a message that %s", async (_, fields, expected) => {
    const res = await signIn(fields);
    expect(code(res)).toBe(expected);
    expect(res.statusCode).toBe(expected === "stale_auth" ? 401 : 400);
    expect(await db.select().from(t.sessions)).toEqual([]);
  });

  it("forgives a clock that is hours off", async () => {
    expect((await signIn({ issuedAt: from(-11 * 60 * 60 * 1000) })).statusCode).toBe(201);
    expect((await signIn({ issuedAt: from(11 * 60 * 60 * 1000) })).statusCode).toBe(201);
  });

  it("refuses a signature of somebody else", async () => {
    const res = await signIn({}, stranger);
    expect([res.statusCode, code(res)]).toEqual([401, "invalid_signature"]);
  });

  it("refuses a text that is no message to sign in with", async () => {
    const message = "I am the owner of this wallet";
    expect(code(await send(message, await holder.signer.signMessage({ message })))).toBe("invalid_sign_in");
  });

  it("says so when the chain cannot be asked about a contract wallet", async () => {
    const down: PersonalSignVerifier = { verify: () => Promise.reject(new Error("rpc timeout")) };
    await app.close();
    app = peopleApi(db, { personalSign: down });
    const res = await signIn();
    expect([res.statusCode, code(res)]).toEqual([503, "chain_unavailable"]);
  });

  it("lets one address try ten times a minute, and does not count the others", async () => {
    for (let i = 0; i < 10; i++) expect((await send("x", "0x00")).statusCode).toBe(400);
    const res = await send("x", "0x00");
    expect([res.statusCode, code(res)]).toEqual([429, "too_many_requests"]);
    expect((await send("x", "0x00", "203.0.113.2")).statusCode).toBe(400);
  });

  // nginx adds the address that it sees behind the one that a client may have made up.
  it("counts by the address that nginx saw", async () => {
    for (let i = 0; i < 10; i++) await send("x", "0x00", `198.51.100.${i}, 203.0.113.1`);
    expect((await send("x", "0x00", "198.51.100.99, 203.0.113.1")).statusCode).toBe(429);
  });

  it("lets the site send a token and take things back from a browser", async () => {
    const res = await app.inject({
      method: "OPTIONS",
      url: "/api/v3/comments/1/like",
      headers: {
        origin: "https://app.test",
        "access-control-request-method": "DELETE",
        "access-control-request-headers": "authorization",
      },
    });
    expect(res.headers["access-control-allow-methods"]).toContain("DELETE");
    expect(res.headers["access-control-allow-headers"]).toBe("authorization");
  });
});
