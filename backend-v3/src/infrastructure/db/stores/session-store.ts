import { and, eq, gt, lt } from "drizzle-orm";
import type { SessionStore } from "../../../application/ports.js";
import type { Session } from "../../../domain/session.js";
import type { DbHandle } from "../client.js";
import * as t from "../schema.js";

export class DrizzleSessionStore implements SessionStore {
  constructor(private readonly db: DbHandle) {}

  async add(session: Session): Promise<boolean> {
    const added = await this.db
      .insert(t.sessions)
      .values(session)
      .onConflictDoNothing({ target: t.sessions.nonce })
      .returning({ nonce: t.sessions.nonce });
    return added.length > 0;
  }

  async find(tokenHash: string): Promise<Session | null> {
    const [row] = await this.db.select().from(t.sessions).where(eq(t.sessions.tokenHash, tokenHash));
    return (row as Session | undefined) ?? null;
  }

  async end(tokenHash: string, at: Date): Promise<void> {
    await this.db
      .update(t.sessions)
      .set({ expiresAt: at })
      .where(and(eq(t.sessions.tokenHash, tokenHash), gt(t.sessions.expiresAt, at)));
  }

  async forget(endedBefore: Date): Promise<void> {
    await this.db.delete(t.sessions).where(lt(t.sessions.expiresAt, endedBefore));
  }
}
