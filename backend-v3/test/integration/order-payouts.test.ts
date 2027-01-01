/**
 * An order ends with the next payout to its cohort. The contract refuses it from then on, so the server must not offer
 * it: whoever tries to fill it would only pay for a failed transaction.
 */

import { afterEach, beforeEach, expect, it } from "vitest";
import { ChainSync } from "../../src/application/chain-sync.js";
import { GetAccountOrders, GetOrderBook } from "../../src/application/orders.js";
import { RAY } from "../../src/domain/constants.js";
import { clearProjections } from "../../src/infrastructure/db/clear-projections.js";
import type { DbHandle } from "../../src/infrastructure/db/client.js";
import { DrizzleOrderStore } from "../../src/infrastructure/db/stores/order-store.js";
import { DrizzleUnitOfWork } from "../../src/infrastructure/db/stores/projection-store.js";
import { DrizzleCampaignQueryStore } from "../../src/infrastructure/db/stores/query-store.js";
import { createTestDb } from "../helpers/db.js";
import { addr, CHAIN_ID, EventScript, FakeChainSource, USDC } from "../helpers/fake-chain.js";

const CAMPAIGN = addr(0xc0);
const FACTORY = addr(0xfa);
const ALICE = addr(0xaa);
const BOB = addr(0xbb);
const silent = { debug() {}, info() {}, warn() {}, error() {} };

let db: DbHandle;
let close: () => Promise<void>;
let orders: DrizzleOrderStore;
let history: EventScript;

/** Two cohorts of 1000 shares each, and nothing paid yet. */
beforeEach(async () => {
  ({ db, close } = await createTestDb());
  orders = new DrizzleOrderStore(db);
  history = new EventScript();
  history.nextBlock().emit({ name: "CampaignCreated", campaign: CAMPAIGN, creator: addr(0xa0), token: addr(0x70) });
  history.nextBlock().emit({ name: "Deposited", campaign: CAMPAIGN, believer: ALICE, amount: 2000n * USDC });
  history.nextBlock().emit({ name: "Withdrawn", campaign: CAMPAIGN, cohortId: 1n, amount: 1000n * USDC, fractionRay: RAY / 2n });
  history.nextBlock().emit({ name: "Withdrawn", campaign: CAMPAIGN, cohortId: 2n, amount: 1000n * USDC, fractionRay: RAY });
  await index();
});
afterEach(() => close());

async function index() {
  const sync = new ChainSync(
    new FakeChainSource(history.events, history.headBlock, FACTORY),
    new DrizzleUnitOfWork(db),
    { chainId: CHAIN_ID, factoryAddress: FACTORY, confirmations: 0, blockRange: 100, startBlock: 1n },
    silent
  );
  while ((await sync.runOnce()) !== null) {
    /* drain */
  }
}

const pay = (cohortId: bigint, amount: bigint) => {
  history.nextBlock().emit({ name: "FundsReturned", campaign: CAMPAIGN, cohortId, amount: amount * USDC });
  return index();
};
const payAll = (amount: bigint) => {
  history.nextBlock().emit({ name: "FundsReturnedToAll", campaign: CAMPAIGN, amount });
  return index();
};

/** Bob bids 0.9 USDC for each of 100 shares of a cohort that had been paid this much per share. */
const bid = (orderHash: `0x${string}`, cohortId: bigint, accRay = 0n) =>
  orders.insertOrder({
    campaign: CAMPAIGN,
    maker: BOB,
    isSell: false,
    cohortId,
    shareAmount: 100n * USDC,
    usdcAmount: 90n * USDC,
    nonce: BigInt(orderHash),
    deadline: 9_999_999_999n,
    accRay,
    orderHash,
    signature: "0xff",
    status: "open",
    filledShares: 0n,
    createdAt: new Date(),
  });

/** What is on offer, in the book of the campaign and on the page of its maker. Both have to agree. */
async function offered() {
  const book = await new GetOrderBook(new DrizzleCampaignQueryStore(db), orders).execute(CAMPAIGN);
  const own = await new GetAccountOrders(orders).execute(BOB);
  const ids = (list: { orderHash: string }[]) => list.map((o) => o.orderHash).sort();
  expect(ids(own)).toEqual(ids(book.orders));
  expect(book.bids.reduce((sum, level) => sum + level.size, 0n)).toBe(BigInt(own.length) * 100n * USDC);
  return ids(own);
}

it("takes an order out of the book with the next payout to its cohort, and leaves the others there", async () => {
  await bid("0x01", 1n);
  await bid("0x02", 2n);
  expect(await offered()).toEqual(["0x01", "0x02"]);

  await pay(1n, 1500n);

  expect(await offered()).toEqual(["0x02"]);
});

it("takes all of them out with a payout to all cohorts, however small", async () => {
  await bid("0x01", 1n);
  await bid("0x02", 2n);

  await payAll(1n);

  expect(await offered()).toEqual([]);
});

it("offers an order that was signed after the payout, until the next one", async () => {
  await pay(1n, 1500n);
  await payAll(200n * USDC);
  // 1.5 for the cohort alone, and 0.1 for everybody.
  await bid("0x01", 1n, (RAY * 16n) / 10n);
  expect(await offered()).toEqual(["0x01"]);

  await pay(1n, 1n);

  expect(await offered()).toEqual([]);
});

// The order is checked and then stored. A payout can be indexed in between.
it("does not offer an order that was stored too late", async () => {
  await pay(1n, 1500n);

  await bid("0x01", 1n);

  expect(await offered()).toEqual([]);
});

it("comes to the same after the chain is read again", async () => {
  await bid("0x01", 1n);
  await bid("0x02", 2n);
  await pay(1n, 1500n);
  await bid("0x03", 1n, (RAY * 15n) / 10n);

  await clearProjections(db);
  expect(await new GetAccountOrders(orders).execute(BOB)).toEqual([]);
  await index();

  expect(await offered()).toEqual(["0x02", "0x03"]);
});
