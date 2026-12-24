import { inArray } from "drizzle-orm";
import type { DbHandle } from "./client.js";
import * as t from "./schema.js";

/** What is there only because of the chain, and comes back when its history is read again. */
const PROJECTIONS = [
  t.chainEvents,
  t.activity,
  t.trades,
  t.shares,
  t.positions,
  t.cohorts,
  t.campaigns,
  t.makerNonces,
  t.indexerCursor,
];

/**
 * Takes the database back to before the first event, all of it or nothing. What people have written exists nowhere
 * else, so orders, campaign details, updates and comments stay. Of an order, only what the chain has made of it starts over.
 */
export async function clearProjections(db: DbHandle): Promise<void> {
  await db.transaction(async (tx) => {
    for (const table of PROJECTIONS) await tx.delete(table);
    // Every fill is added to what is there, so an order that is still open has to begin with none as well.
    await tx.update(t.orders).set({ filledShares: 0n });
    // Cancelled ones will be cancelled again. Until then they must not come back to the book.
    await tx.update(t.orders).set({ status: "open" }).where(inArray(t.orders.status, ["filled", "invalidated"]));
  });
}
