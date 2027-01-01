import { and, count, desc, eq, gte, lt } from "drizzle-orm";
import type { NewUpdate, UpdateStore } from "../../../application/ports.js";
import type { Address, Hex } from "../../../domain/types.js";
import type { Update } from "../../../domain/updates.js";
import type { DbHandle } from "../client.js";
import { oneAtATime } from "../one-at-a-time.js";
import * as t from "../schema.js";

const u = t.campaignUpdates;

export class DrizzleUpdateStore implements UpdateStore {
  constructor(private readonly db: DbHandle) {}

  async list(campaign: Address, signer: Address, limit: number, before?: number): Promise<Update[]> {
    const rows = await this.db
      .select()
      .from(u)
      .where(and(eq(u.campaign, campaign), eq(u.signer, signer), before === undefined ? undefined : lt(u.id, before)))
      .orderBy(desc(u.id))
      .limit(limit);
    return rows.map(toUpdate);
  }

  async findSame({ campaign, signer, body }: Pick<Update, "campaign" | "signer" | "body">, since: Date): Promise<Update | null> {
    const [row] = await this.db
      .select()
      .from(u)
      .where(and(eq(u.campaign, campaign), eq(u.signer, signer), eq(u.body, body), gte(u.createdAt, since)))
      .limit(1);
    return row ? toUpdate(row) : null;
  }

  async countSince(campaign: Address, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ n: count() })
      .from(u)
      .where(and(eq(u.campaign, campaign), gte(u.createdAt, since)));
    return row?.n ?? 0;
  }

  async add({ proof, ...update }: NewUpdate): Promise<Update | null> {
    const [row] = await this.db.insert(u).values({ ...update, ...proof }).onConflictDoNothing().returning();
    return row ? toUpdate(row) : null;
  }

  oneAtATime<T>(campaign: Address, write: (updates: UpdateStore) => Promise<T>): Promise<T> {
    return oneAtATime(this.db, [`updates in ${campaign}`], (tx) => write(new DrizzleUpdateStore(tx)));
  }
}

function toUpdate({ message, signature, ...row }: typeof u.$inferSelect): Update {
  return {
    ...row,
    campaign: row.campaign as Address,
    signer: row.signer as Address,
    proof: { message, signature: signature as Hex },
  };
}
