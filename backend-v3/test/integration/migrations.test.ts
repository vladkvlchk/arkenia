/** Migrations that move data, run against a database that already has some. */

import { readFileSync } from "node:fs";
import { join } from "node:path";
import { PGlite } from "@electric-sql/pglite";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { migrationsFolder } from "../../src/infrastructure/db/migrate.js";

describe("migrations", () => {
  let db: PGlite;
  const apply = (tag: string) => db.exec(readFileSync(join(migrationsFolder, `${tag}.sql`), "utf8"));

  beforeEach(() => {
    db = new PGlite();
  });
  afterEach(() => db.close());

  // Without this, the first edit after the update would look like the first version ever, and what
  // it replaced would be lost.
  it("0002 starts the log with the details that are already there", async () => {
    await apply("0000_init");
    await apply("0001_campaign_details");
    await db.exec(`INSERT INTO campaign_metadata (campaign, name, description, cover_url, updated_at, auth_issued_at)
      VALUES ('0xa', 'Old', 'Words.', 'https://covers.test/a', '2026-12-02T19:53:23Z', '2026-12-02T19:53:20Z')`);

    await apply("0002_campaign_metadata_log");

    const { rows } = await db.query("SELECT * FROM campaign_metadata_log");
    expect(rows).toEqual([
      {
        id: 1,
        campaign: "0xa",
        at: new Date("2026-12-02T19:53:23Z"),
        issued_at: new Date("2026-12-02T19:53:20Z"),
        signer: null,
        name: "Old",
        description: "Words.",
        cover_url: "https://covers.test/a",
        message: null,
        signature: null,
      },
    ]);
  });

  // They were signed without the payout counter. Left open, they would stand in the book, and nobody could fill them.
  it("0004 takes the orders from before out of the book, and keeps what became of the others", async () => {
    for (const tag of ["0000_init", "0001_campaign_details", "0002_campaign_metadata_log", "0003_campaign_v4"]) {
      await apply(tag);
    }
    for (const status of ["open", "filled", "cancelled"]) {
      await db.exec(`INSERT INTO orders (campaign, order_hash, maker, is_sell, cohort_id, share_amount, usdc_amount, nonce,
          deadline, signature, status, filled_shares)
        VALUES ('0xa', '0x${status}', '0xb', true, 1, 1, 1, 1, 1, '0x', '${status}', 0)`);
    }

    await apply("0004_order_acc_ray");

    const { rows } = await db.query("SELECT order_hash, status, acc_ray FROM orders ORDER BY order_hash");
    expect(rows).toEqual([
      { order_hash: "0xcancelled", status: "cancelled", acc_ray: "0" },
      { order_hash: "0xfilled", status: "filled", acc_ray: "0" },
      { order_hash: "0xopen", status: "invalidated", acc_ray: "0" },
    ]);
    // From now on it has to be said.
    await expect(
      db.exec(`INSERT INTO orders (campaign, order_hash, maker, is_sell, cohort_id, share_amount, usdc_amount, nonce,
          deadline, signature, status, filled_shares) VALUES ('0xa', '0x1', '0xb', true, 1, 1, 1, 1, 1, '0x', 'open', 0)`)
    ).rejects.toThrow(/acc_ray/);
  });
});
