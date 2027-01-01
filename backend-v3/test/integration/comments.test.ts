/** Comments over HTTP: who reads what, who may write, and what is left of a comment that was taken away. */

import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { FIRST_REPLIES, PER_CAMPAIGN_HOUR, PER_DAY, PER_MINUTE } from "../../src/application/comments.js";
import { COMMENT_MAX } from "../../src/domain/comments.js";
import type { Address } from "../../src/domain/types.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import * as t from "../../src/infrastructure/db/schema.js";
import { DrizzleProjectionStore } from "../../src/infrastructure/db/stores/projection-store.js";
import {
  addCampaign,
  creator,
  holder,
  moderator,
  peopleApi,
  signInMessage,
  stranger,
  type Wallet,
} from "../helpers/api.js";
import { DrizzleCommentStore } from "../../src/infrastructure/db/stores/comment-store.js";
import { createTestDb } from "../helpers/db.js";
import { addr } from "../helpers/fake-chain.js";

const CAMPAIGN = addr(0xc0);
const OTHER_CAMPAIGN = addr(0xc1);
const SOMEBODY = addr(0x5b);
const MINUTE = 60_000;

describe("comments", () => {
  let db: DbHandle;
  let close: () => Promise<void>;
  let app: FastifyInstance;
  const tokens = new Map<Wallet, string>();

  beforeAll(async () => {
    ({ db, close } = await createTestDb());
    await addCampaign(db, CAMPAIGN, creator.address);
    await addCampaign(db, OTHER_CAMPAIGN, creator.address);
    const signIns = peopleApi(db);
    for (const wallet of [creator, holder, stranger, moderator]) {
      const message = signInMessage(wallet);
      const signature = await wallet.signer.signMessage({ message });
      const res = await signIns.inject({ method: "POST", url: "/api/v3/session", payload: { message, signature } });
      tokens.set(wallet, res.json().token);
    }
    await signIns.close();
  });
  afterAll(() => close());

  beforeEach(async () => {
    for (const table of [t.comments, t.commentLikes, t.positions, t.shares]) await db.delete(table);
    await inPool(holder.address, 100n);
    app = peopleApi(db);
    await app.ready();
  });
  afterEach(() => app.close());

  // ─────────────────────────── helpers ───────────────────────────

  const inPool = (account: Address, poolBalance: bigint) =>
    new DrizzleProjectionStore(db).upsertPosition({
      campaign: CAMPAIGN,
      account,
      poolBalance,
      settledUpTo: 0,
      accruedReward: 0n,
    });

  const as = (wallet?: Wallet) => (wallet ? { authorization: `Bearer ${tokens.get(wallet)}` } : {});

  const post = (wallet: Wallet | undefined, body: string, replyTo?: string, campaign = CAMPAIGN) =>
    app.inject({
      method: "POST",
      url: `/api/v3/campaigns/${campaign}/comments`,
      headers: as(wallet),
      payload: { body, ...(replyTo ? { replyTo } : {}) },
    });

  /** Writes a comment and gives its id. */
  const say = async (wallet: Wallet, body: string, replyTo?: string): Promise<string> => {
    const res = await post(wallet, body, replyTo);
    expect(res.statusCode, res.body).toBe(201);
    return res.json().comment.id;
  };

  const act = (method: "PUT" | "DELETE", path: string, wallet?: Wallet) =>
    app.inject({ method, url: `/api/v3/comments/${path}`, headers: as(wallet) });
  const remove = (id: string, wallet?: Wallet) => act("DELETE", id, wallet);
  const like = (id: string, wallet?: Wallet) => act("PUT", `${id}/like`, wallet);
  const unlike = (id: string, wallet?: Wallet) => act("DELETE", `${id}/like`, wallet);

  const get = (path: string) => app.inject({ method: "GET", url: `/api/v3/${path}` });
  const read = async (query = "") => (await get(`campaigns/${CAMPAIGN}/comments${query}`)).json();
  const bodies = (comments: { body?: string }[]) => comments.map((c) => c.body);

  const code = (res: { json(): { error: { code: string } } }) => res.json().error.code;

  /** Comments that are there already, without the limits on writing. */
  const wrote = (count: number, author: Address, ago: number, campaign = CAMPAIGN) =>
    db.insert(t.comments).values(
      Array.from({ length: count }, (_, i) => ({
        campaign,
        author,
        body: `${i + 1}`,
        createdAt: new Date(Date.now() - ago),
      }))
    );

  // ─────────────────────────── reading ───────────────────────────

  it("begins with nothing", async () => {
    expect(await read()).toEqual({ comments: [], total: 0 });
  });

  it("says who wrote a comment, and what they are to the campaign", async () => {
    await say(stranger, "Is this real?");
    await say(holder, "I have money in it.");
    await say(creator, "It is.");
    const { comments, total } = await read();
    expect(total).toBe(3);
    expect(comments).toMatchObject([
      { author: creator.address, byCreator: true, byHolder: false, body: "It is." },
      { author: holder.address, byCreator: false, byHolder: true, body: "I have money in it." },
      { author: stranger.address, byCreator: false, byHolder: false, body: "Is this real?" },
    ]);
    expect(comments[0]).toMatchObject({ likes: 0, liked: false, replyCount: 0, replies: [] });
    expect(Date.now() - Date.parse(comments[0].createdAt)).toBeLessThan(MINUTE);
  });

  it("counts shares as money too, and nobody whose money is gone", async () => {
    await new DrizzleProjectionStore(db).upsertShare({
      campaign: CAMPAIGN,
      cohortId: 1,
      account: stranger.address,
      shares: 1n,
      rewardDebt: 0n,
    });
    await say(stranger, "I bought shares.");
    await say(holder, "I am leaving.");
    await inPool(holder.address, 0n);
    // Money in another campaign says nothing about this one.
    await db.insert(t.shares).values({
      campaign: OTHER_CAMPAIGN,
      cohortId: 1,
      account: holder.address,
      shares: 5n,
      rewardDebt: 0n,
    });
    expect((await read()).comments).toMatchObject([{ byHolder: false }, { byHolder: true }]);
  });

  it("gives them page by page, newest or oldest first", async () => {
    await wrote(5, SOMEBODY, MINUTE);
    for (const [sort, expected] of [
      ["newest", ["5", "4", "3", "2", "1"]],
      ["oldest", ["1", "2", "3", "4", "5"]],
    ] as const) {
      const seen: (string | undefined)[] = [];
      let cursor: string | undefined;
      do {
        const page = await read(`?sort=${sort}&limit=2${cursor ? `&cursor=${cursor}` : ""}`);
        expect(page.total).toBe(5);
        seen.push(...bodies(page.comments));
        cursor = page.next;
      } while (cursor);
      expect(seen).toEqual(expected);
    }
  });

  it("puts the most liked first, and equal ones by age, across pages", async () => {
    const ids = [];
    for (const body of ["none", "one", "two", "one too"]) ids.push(await say(stranger, body));
    await like(ids[2]!, holder);
    await like(ids[2]!, stranger);
    await like(ids[1]!, holder);
    await like(ids[3]!, stranger);
    const first = await read("?sort=top&limit=2");
    expect(bodies(first.comments)).toEqual(["two", "one too"]);
    const second = await read(`?sort=top&limit=2&cursor=${first.next}`);
    expect(bodies(second.comments)).toEqual(["one", "none"]);
    expect(second.next).toBeUndefined();
  });

  it("shows only holders and the creator when asked to, replies included", async () => {
    const question = await say(holder, "When is the next round?");
    await say(stranger, "Send me money!", question);
    await say(creator, "In spring.", question);
    await say(stranger, "Buy my coin!");
    const { comments, total } = await read("?holders=only");
    expect(bodies(comments)).toEqual(["When is the next round?"]);
    expect(comments[0].replyCount).toBe(1);
    expect(bodies(comments[0].replies)).toEqual(["In spring."]);
    expect(total).toBe(4); // of the campaign, whatever is shown of it
  });

  it("keeps campaigns apart", async () => {
    await say(holder, "Here");
    await post(holder, "There", undefined, OTHER_CAMPAIGN);
    expect(bodies((await read()).comments)).toEqual(["Here"]);
  });

  it("knows no comments of a campaign that is not indexed", async () => {
    const unknown = addr(0xdead);
    const res = await get(`campaigns/${unknown}/comments`);
    expect([res.statusCode, code(res)]).toEqual([404, "unknown_campaign"]);
    expect(code(await post(holder, "First!", undefined, unknown))).toBe("unknown_campaign");
  });

  it.each(["?sort=best", "?limit=0", "?limit=51", "?cursor=5", "?cursor=1.2;", "?account=me", "?holders=1"])(
    "does not guess what %s means",
    async (query) => {
      const res = await get(`campaigns/${CAMPAIGN}/comments${query}`);
      expect([res.statusCode, code(res)]).toEqual([400, "invalid_request"]);
    }
  );

  // ─────────────────────────── writing ───────────────────────────

  it("lets nobody write without signing in", async () => {
    const id = await say(holder, "Hello");
    for (const res of [await post(undefined, "Hi"), await remove(id), await like(id), await unlike(id)]) {
      expect([res.statusCode, code(res)]).toEqual([401, "signed_out"]);
    }
    expect((await read()).total).toBe(1);
  });

  it("keeps the words as they can be read", async () => {
    const res = await post(holder, "  one\r\n\r\n\r\ntwo\u202E  ");
    expect(res.json().comment.body).toBe("one\n\ntwo");
    expect(bodies((await read()).comments)).toEqual(["one\n\ntwo"]);
  });

  it("takes a comment as long as allowed, and neither a longer nor an empty one", async () => {
    await say(holder, "a".repeat(COMMENT_MAX));
    for (const body of ["a".repeat(COMMENT_MAX + 1), " \n ", "\u200B"]) {
      const res = await post(holder, body);
      expect([res.statusCode, code(res)]).toEqual([400, "invalid_comment"]);
    }
  });

  it("answers with the comment as others will see it", async () => {
    const question = await say(stranger, "When?");
    const { comment } = (await post(holder, "Soon", question)).json();
    const [thread] = (await read()).comments;
    expect(thread.replies).toEqual([comment]);
  });

  it("holds an account to so many comments a minute and a day", async () => {
    for (let i = 0; i < PER_MINUTE; i++) await say(holder, `${i}`);
    const tooFast = await post(holder, "one more");
    expect([tooFast.statusCode, code(tooFast)]).toEqual([429, "too_many_comments"]);
    await say(stranger, "I have not said anything yet");

    await db.delete(t.comments);
    await wrote(PER_DAY - 1, holder.address, 2 * MINUTE);
    await say(holder, "the last one today");
    expect(code(await post(holder, "one more"))).toBe("too_many_comments");
  });

  it("holds these limits when many comments arrive at once", async () => {
    const send = (wallet: Wallet, count: number) =>
      Promise.all(Array.from({ length: count }, async (_, i) => (await post(wallet, `${i}`)).statusCode));
    const taken = (codes: number[]) => codes.filter((status) => status === 201).length;
    expect(taken(await send(holder, PER_MINUTE + 7))).toBe(PER_MINUTE);

    await db.delete(t.comments);
    await wrote(PER_CAMPAIGN_HOUR - 1, SOMEBODY, 30 * MINUTE);
    expect(taken(await send(stranger, PER_MINUTE))).toBe(1);
  });

  // PGlite has one connection and never mixes requests, so the two limits above would hold there without a lock.
  it("lets nobody else write between the count and the comment", async () => {
    const store = new DrizzleCommentStore(db);
    const order: string[] = [];
    const first = store.oneAtATime(CAMPAIGN, holder.address, async () => {
      order.push("first in");
      await new Promise((resolve) => setTimeout(resolve, 30));
      order.push("first out");
    });
    const second = store.oneAtATime(CAMPAIGN, holder.address, async () => void order.push("second in"));
    await Promise.all([first, second]);
    expect(order).toEqual(["first in", "first out", "second in"]);
  });

  it("stores the same words only once when they arrive twice at once", async () => {
    const [first, second] = await Promise.all([say(holder, "Hello"), say(holder, "Hello")]);
    expect(first).toBe(second);
    expect(await read()).toMatchObject({ total: 1 });
  });

  it("takes the same words sent again for the same comment", async () => {
    const id = await say(holder, "When does round 2 close?");
    for (let i = 0; i < PER_MINUTE; i++) expect(await say(holder, " When does round 2 close? ")).toBe(id);
    expect(await read()).toMatchObject({ total: 1 });
    // The limits are for new ones, and nobody lost one of theirs.
    await say(holder, "Never mind");
  });

  it("knows other comments with the same words", async () => {
    const id = await say(holder, "+1");
    const ids = [
      id,
      await say(stranger, "+1"),
      await say(holder, "+1", id),
      (await post(holder, "+1", undefined, OTHER_CAMPAIGN)).json().comment.id,
    ];
    await remove(id, holder);
    ids.push(await say(holder, "+1"));
    expect(new Set(ids).size).toBe(5);

    await db.delete(t.comments);
    await wrote(1, holder.address, 11 * MINUTE); // says "1"
    await say(holder, "1");
    expect(await read()).toMatchObject({ total: 2 });
  });

  it("does not give a comment back for one that was deleted", async () => {
    for (let i = 0; i < PER_MINUTE; i++) await remove(await say(holder, `${i}`), holder);
    expect(code(await post(holder, "one more"))).toBe("too_many_comments");
  });

  it("lets those with money in a campaign write while others flood it", async () => {
    await wrote(PER_CAMPAIGN_HOUR, SOMEBODY, 30 * MINUTE);
    const res = await post(stranger, "Hello?");
    expect([res.statusCode, code(res)]).toEqual([429, "too_many_comments"]);
    await say(holder, "What is going on here?");
    await say(creator, "Spam. I am removing it.");
    expect((await post(stranger, "Hello?", undefined, OTHER_CAMPAIGN)).statusCode).toBe(201);
  });

  // ─────────────────────────── replies ───────────────────────────

  it("gives the first replies with a comment, and the rest in pages", async () => {
    const question = await say(holder, "Any news?");
    await db.insert(t.comments).values(
      Array.from({ length: 6 }, (_, i) => ({
        campaign: CAMPAIGN,
        author: SOMEBODY,
        body: `reply ${i + 1}`,
        threadId: Number(question),
        replyToId: Number(question),
        createdAt: new Date(),
      }))
    );
    const other = await say(holder, "Something else");
    await say(creator, "Yes", other);

    const { comments, total } = await read();
    expect(total).toBe(9);
    expect(comments).toMatchObject([
      { body: "Something else", replyCount: 1, replies: [{ body: "Yes" }] },
      { body: "Any news?", replyCount: 6 },
    ]);
    const shown = comments[1].replies;
    expect(shown).toHaveLength(FIRST_REPLIES);
    expect(bodies(shown)).toEqual(["reply 1", "reply 2", "reply 3"]);

    const rest = (await get(`comments/${question}/replies?limit=2&after=${shown.at(-1).id}`)).json();
    expect(bodies(rest.replies)).toEqual(["reply 4", "reply 5"]);
    const last = (await get(`comments/${question}/replies?limit=2&after=${rest.next}`)).json();
    expect(bodies(last.replies)).toEqual(["reply 6"]);
    expect(last.next).toBeUndefined();
  });

  it("puts a reply to a reply into the same thread, and says whom it answers", async () => {
    const question = await say(holder, "When?");
    const answer = await say(creator, "Soon", question);
    await say(stranger, "How soon?", answer);
    const { comments } = await read();
    expect(comments).toHaveLength(1);
    expect(comments[0].replies).toMatchObject([
      { body: "Soon", replyTo: { id: question, author: holder.address } },
      { body: "How soon?", replyTo: { id: answer, author: creator.address } },
    ]);
    expect(comments[0].replyTo).toBeUndefined();
  });

  it("knows no replies of a reply, and none of a comment that is not there", async () => {
    const answer = await say(creator, "Soon", await say(holder, "When?"));
    expect((await get(`comments/${answer}/replies`)).statusCode).toBe(404);
    expect((await get("comments/999999/replies")).statusCode).toBe(404);
    expect((await get("comments/abc/replies")).statusCode).toBe(400);
    expect((await get("comments/99999999999999999999/replies")).statusCode).toBe(400);
  });

  it("does not take an answer to what is not there, or is somewhere else", async () => {
    const elsewhere = (await post(holder, "There", undefined, OTHER_CAMPAIGN)).json().comment.id;
    const deleted = await say(holder, "Never mind");
    await remove(deleted, holder);
    for (const replyTo of [elsewhere, deleted, "999999"]) {
      const res = await post(stranger, "What?", replyTo);
      expect([res.statusCode, code(res)]).toEqual([404, "unknown_comment"]);
    }
  });

  // ─────────────────────────── taking away ───────────────────────────

  it("takes a comment away for its author, without a trace", async () => {
    const id = await say(holder, "My phone number is 555");
    expect((await remove(id, holder)).json()).toEqual({ removedBy: "author" });
    expect(await read()).toEqual({ comments: [], total: 0 });
  });

  it("keeps the thread of a deleted comment, without its words, as long as somebody has answered", async () => {
    const question = await say(holder, "secret words");
    const answer = await say(creator, "Answer", question);
    await remove(question, holder);

    const { comments, total } = await read();
    expect(total).toBe(1);
    expect(comments).toEqual([
      expect.objectContaining({ id: question, removedBy: "author", replyCount: 1 }),
    ]);
    expect(comments[0].replies[0].body).toBe("Answer");
    expect(comments[0]).not.toHaveProperty("author");
    expect(comments[0].replies[0]).not.toHaveProperty("replyTo");
    expect(JSON.stringify(comments)).not.toContain("secret words");
    expect(JSON.stringify(comments)).not.toContain(holder.address);

    await remove(answer, creator);
    expect(await read()).toEqual({ comments: [], total: 0 });
  });

  it("leaves a trace of what the creator takes away", async () => {
    const critic = await say(stranger, "This is a scam");
    const reply = await say(stranger, "I said a scam", await say(holder, "What do you mean?"));
    expect((await remove(critic, creator)).json()).toEqual({ removedBy: "creator" });
    await remove(reply, creator);

    const { comments, total } = await read();
    expect(total).toBe(1);
    expect(comments).toMatchObject([
      { body: "What do you mean?", replyCount: 1, replies: [{ id: reply, removedBy: "creator" }] },
      { id: critic, removedBy: "creator" },
    ]);
    expect(JSON.stringify(comments)).not.toMatch(new RegExp(`scam|${stranger.address}`));
  });

  it("takes spam away for a moderator, without a trace, in any campaign", async () => {
    const spam = (await post(stranger, "Buy my coin!", undefined, OTHER_CAMPAIGN)).json().comment.id;
    expect((await remove(spam, moderator)).json()).toEqual({ removedBy: "moderator" });
    expect((await get(`campaigns/${OTHER_CAMPAIGN}/comments`)).json().total).toBe(0);
    expect((await get(`campaigns/${OTHER_CAMPAIGN}/comments`)).json().comments).toEqual([]);
  });

  it("does not let others take a comment away", async () => {
    const id = await say(holder, "Hello");
    const res = await remove(id, stranger);
    expect([res.statusCode, code(res)]).toEqual([403, "not_allowed"]);
    expect((await read()).total).toBe(1);
  });

  it("keeps the first word on who took it away", async () => {
    const id = await say(stranger, "This is a scam");
    await remove(id, creator);
    expect((await remove(id, stranger)).statusCode).toBe(404);
    expect((await read()).comments).toMatchObject([{ id, removedBy: "creator" }]);

    const both = await say(stranger, "I said a scam");
    await Promise.all([remove(both, creator), remove(both, stranger)]);
    expect((await read()).comments[0]).toMatchObject({ id: both, removedBy: "creator" });
  });

  // ─────────────────────────── likes ───────────────────────────

  it("counts one like of each account", async () => {
    const id = await say(holder, "Good news");
    expect((await like(id, stranger)).json()).toEqual({ likes: 1, liked: true });
    expect((await like(id, stranger)).json()).toEqual({ likes: 1, liked: true });
    expect((await like(id, holder)).json()).toEqual({ likes: 2, liked: true });
    expect((await unlike(id, stranger)).json()).toEqual({ likes: 1, liked: false });
    expect((await unlike(id, stranger)).json()).toEqual({ likes: 1, liked: false });
  });

  it("counts right when many come at once", async () => {
    const id = await say(holder, "Good news");
    await Promise.all([like(id, stranger), like(id, stranger), like(id, holder), like(id, creator)]);
    expect((await read()).comments[0].likes).toBe(3);
  });

  it("shows a reader what they like, in replies too", async () => {
    const question = await say(holder, "When?");
    const answer = await say(creator, "Soon", question);
    await like(answer, stranger);
    const seenBy = async (account: Address) => (await read(`?account=${account}`)).comments[0];
    expect(await seenBy(stranger.address)).toMatchObject({ liked: false, replies: [{ liked: true, likes: 1 }] });
    expect(await seenBy(stranger.signer.address)).toMatchObject({ replies: [{ liked: true }] });
    expect(await seenBy(holder.address)).toMatchObject({ replies: [{ liked: false, likes: 1 }] });
  });

  it("does not count likes of what is not there", async () => {
    const id = await say(holder, "Never mind");
    await remove(id, holder);
    for (const res of [await like(id, stranger), await like("999999", stranger), await unlike(id, stranger)]) {
      expect([res.statusCode, code(res)]).toEqual([404, "unknown_comment"]);
    }
  });
});
