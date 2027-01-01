import { sql } from "drizzle-orm";
import type { DbHandle } from "./client.js";

/**
 * Runs the work in a transaction, while nobody else is inside with any of the same keys. A limit needs this: requests
 * that arrive together would all count first, all find room, and all write.
 *
 * The keys are not rows, because there may be no row yet. Postgres lets them go when the transaction ends.
 */
export function oneAtATime<T>(db: DbHandle, keys: string[], work: (tx: DbHandle) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    // Always in the same order, or two requests could each hold what the other one waits for.
    for (const key of [...keys].sort()) await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${key}, 0))`);
    return work(tx);
  });
}
