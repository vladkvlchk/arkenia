/**
 * `npm run reindex` and the replay after it have to end where they began. Whatever comes back different is wrong on
 * the site until somebody notices, and it is run on the day when something has already gone wrong.
 */

import { afterEach, beforeEach, expect, it } from "vitest";
import { ChainSync } from "../../src/application/chain-sync.js";
import { RAY } from "../../src/domain/constants.js";
import type { StoredOrder } from "../../src/domain/types.js";
import { clearProjections } from "../../src/infrastructure/db/clear-projections.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import * as t from "../../src/infrastructure/db/schema.js";
import { DrizzleOrderStore } from "../../src/infrastructure/db/stores/order-store.js";
import { DrizzleUnitOfWork } from "../../src/infrastructure/db/stores/projection-store.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID, EventScript, FakeChainSource, USDC } from "../helpers/fake-chain.js";

const CAMPAIGN = addr(0xc0);
const FACTORY = addr(0xfa);
const [CREATOR, A, B] = [addr(0xa0), addr(0xaa), addr(0xbb)];
const silent = { debug() {}, info() {}, warn() {}, error() {} };

const TABLES = {
  campaigns: t.campaigns,
  cohorts: t.cohorts,
  positions: t.positions,
  shares: t.shares,
  activity: t.activity,
  trades: t.trades,
  makerNonces: t.makerNonces,
  chainEvents: t.chainEvents,
  orders: t.orders,
  campaignMetadata: t.campaignMetadata,
  comments: t.comments,
  commentLikes: t.commentLikes,
  campaignUpdates: t.campaignUpdates,
};

let db: DbHandle;
let close: () => Promise<void>;
let script: EventScript;

/** The history: a round, and four orders for its shares with a different fate each. */
beforeEach(async () => {
  ({ db, close } = await createTestDb());
  const order: StoredOrder = {
    orderHash: "0x01",
    campaign: CAMPAIGN,
    maker: A,
    isSell: true,
    cohortId: 1n,
    shareAmount: 100n * USDC,
    usdcAmount: 115n * USDC,
    nonce: 5n,
    deadline: 9_999_999_999n,
    accRay: 0n,
    signature: "0xff",
    status: "open",
    filledShares: 0n,
    createdAt: new Date(),
  };
  const orders = new DrizzleOrderStore(db);
  await orders.insertOrder({ ...order, orderHash: "0xpart" });
  await orders.insertOrder({ ...order, orderHash: "0xfull", nonce: 6n });
  await orders.insertOrder({ ...order, orderHash: "0xcancelled", nonce: 7n });
  await orders.insertOrder({ ...order, orderHash: "0xinvalidated", nonce: 1n });
  await db.insert(t.campaignMetadata).values({
    campaign: CAMPAIGN,
    name: "Aurora Compute",
    description: "Signed by its creator",
    updatedAt: new Date(),
    authIssuedAt: new Date(),
  });
  await db.insert(t.comments).values({ campaign: CAMPAIGN, author: B, body: "Hello", likes: 1, createdAt: new Date() });
  await db.insert(t.commentLikes).values({ commentId: 1, account: A });
  await db.insert(t.campaignUpdates).values({
    campaign: CAMPAIGN,
    signer: CREATOR,
    body: "Round 1 is at work",
    createdAt: new Date(),
    issuedAt: new Date(),
    message: "Arkenia campaign update\n…",
    signature: "0xff",
  });

  const fill = (orderHash: `0x${string}`, shares: bigint) =>
    script.nextBlock().emit({
      name: "OrderFilled",
      campaign: CAMPAIGN,
      orderHash,
      maker: A,
      taker: B,
      cohortId: 1n,
      shares: shares * USDC,
      usdc: shares * USDC,
      makerIsSeller: true,
    });
  script = new EventScript();
  script.nextBlock().emit({ name: "CampaignCreated", campaign: CAMPAIGN, creator: CREATOR, token: addr(0x70) });
  script.nextBlock().emit({ name: "Deposited", campaign: CAMPAIGN, believer: A, amount: 1000n * USDC });
  script.nextBlock().emit({ name: "Withdrawn", campaign: CAMPAIGN, cohortId: 1n, amount: 500n * USDC, fractionRay: RAY / 2n });
  script.nextBlock().emit({ name: "Settled", campaign: CAMPAIGN, user: A, uptoCohort: 1n });
  script.nextBlock().emit({ name: "FundsReturnedToAll", campaign: CAMPAIGN, amount: 50n * USDC });
  fill("0xpart", 40n);
  fill("0xpart", 20n);
  fill("0xfull", 100n);
  fill("0xcancelled", 10n);
  script.nextBlock().emit({ name: "OrderCancelled", campaign: CAMPAIGN, orderHash: "0xcancelled", maker: A });
  fill("0xinvalidated", 10n);
  script.nextBlock().emit({ name: "OrdersInvalidated", campaign: CAMPAIGN, maker: A, minValidNonce: 4n });
  await index();
});
afterEach(() => close());

async function index() {
  const sync = new ChainSync(
    new FakeChainSource(script.events, script.headBlock, FACTORY),
    new DrizzleUnitOfWork(db),
    { chainId: CHAIN_ID, factoryAddress: FACTORY, confirmations: 0, blockRange: 4, startBlock: 1n },
    silent
  );
  while ((await sync.runOnce()) !== null) {
    /* drain */
  }
}

async function everything() {
  const rows = Object.entries(TABLES).map(async ([name, table]) => {
    const text = (row: object) => JSON.stringify(row, (_, value) => (typeof value === "bigint" ? String(value) : value));
    return [name, (await db.select().from(table)).map(text).sort()];
  });
  return Object.fromEntries(await Promise.all(rows)) as Record<keyof typeof TABLES, string[]>;
}

const book = async () => {
  const rows = await db.select().from(t.orders);
  return Object.fromEntries(rows.map((o) => [o.orderHash, [o.status, o.filledShares / USDC]]));
};

it("gives back everything that was there", async () => {
  const before = await everything();
  for (const [table, rows] of Object.entries(before)) expect(rows, table).not.toEqual([]);

  await clearProjections(db);
  await index();

  expect(await everything()).toEqual(before);
  expect(await book()).toEqual({
    "0xpart": ["open", 60n],
    "0xfull": ["filled", 100n],
    "0xcancelled": ["cancelled", 10n],
    "0xinvalidated": ["invalidated", 10n],
  });
});

it("keeps what people have written, and cancelled orders out of the book, until the replay is there", async () => {
  const { campaignMetadata, comments, commentLikes, campaignUpdates } = await everything();

  await clearProjections(db);

  expect(await everything()).toMatchObject({ campaignMetadata, comments, commentLikes, campaignUpdates });
  expect(await book()).toEqual({
    "0xpart": ["open", 0n],
    "0xfull": ["open", 0n],
    "0xcancelled": ["cancelled", 0n],
    "0xinvalidated": ["open", 0n],
  });
});
