import { and, count, desc, eq, gte, isNotNull, sql } from "drizzle-orm";
import type { MetadataStore } from "../../../application/ports.js";
import { LINK_KINDS, type LinkKind, type Links } from "../../../domain/links.js";
import type { Address, DetailsLogLine, Hex, SignedMessage, StoredMetadata } from "../../../domain/types.js";
import type { DbHandle } from "../client.js";
import * as t from "../schema.js";

export class DrizzleMetadataStore implements MetadataStore {
  constructor(private readonly db: DbHandle) {}

  async get(campaign: Address): Promise<StoredMetadata | null> {
    const rows = await this.db
      .select()
      .from(t.campaignMetadata)
      .where(eq(t.campaignMetadata.campaign, campaign.toLowerCase()));
    const r = rows[0];
    if (!r) return null;
    return {
      campaign: r.campaign as Address,
      name: r.name,
      description: r.description,
      links: linksOf(r),
      ...(r.coverUrl ? { coverUrl: r.coverUrl } : {}),
      updatedAt: r.updatedAt,
      issuedAt: r.authIssuedAt,
      ...(r.signer ? { signer: r.signer as Address } : {}),
      ...(r.coverDigest ? { coverDigest: r.coverDigest } : {}),
      ...(r.pendingCoverDigest ? { pendingCoverDigest: r.pendingCoverDigest } : {}),
    };
  }

  async put(meta: StoredMetadata, proof: SignedMessage): Promise<boolean> {
    const values = {
      campaign: meta.campaign.toLowerCase(),
      name: meta.name,
      description: meta.description,
      website: meta.links.website ?? null,
      x: meta.links.x ?? null,
      discord: meta.links.discord ?? null,
      coverUrl: meta.coverUrl ?? null,
      updatedAt: meta.updatedAt,
      authIssuedAt: meta.issuedAt,
      signer: meta.signer?.toLowerCase() ?? null,
      coverDigest: meta.coverDigest ?? null,
      pendingCoverDigest: meta.pendingCoverDigest ?? null,
    };
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .insert(t.campaignMetadata)
        .values(values)
        .onConflictDoUpdate({
          target: t.campaignMetadata.campaign,
          set: values,
          // Only a newer version may replace a stored one. The exception is a row signed by someone
          // who is not the campaign's creator (a re-org put another campaign at this address): its
          // timestamp means nothing to the real creator.
          setWhere: sql`${t.campaignMetadata.authIssuedAt} < excluded.auth_issued_at
            OR ${t.campaignMetadata.signer} <> excluded.signer`,
        })
        .returning();
      if (!row) return false;
      await tx.insert(t.campaignMetadataLog).values({ ...logLine(row), ...proof });
      return true;
    });
  }

  async attachCover(campaign: Address, digest: string, coverUrl: string): Promise<boolean> {
    return this.db.transaction(async (tx) => {
      const [row] = await tx
        .update(t.campaignMetadata)
        .set({ coverUrl, coverDigest: digest, pendingCoverDigest: null, updatedAt: new Date() })
        .where(
          and(
            eq(t.campaignMetadata.campaign, campaign.toLowerCase()),
            eq(t.campaignMetadata.pendingCoverDigest, digest)
          )
        )
        .returning();
      if (!row) return false;
      await tx.insert(t.campaignMetadataLog).values(logLine(row));
      return true;
    });
  }

  async readLog(campaign: Address, limit: number): Promise<DetailsLogLine[]> {
    const rows = await this.db
      .select()
      .from(t.campaignMetadataLog)
      .where(eq(t.campaignMetadataLog.campaign, campaign.toLowerCase()))
      .orderBy(desc(t.campaignMetadataLog.id))
      .limit(limit);
    return rows.reverse().map((r) => ({
      id: r.id,
      at: r.at,
      issuedAt: r.issuedAt,
      ...(r.signer ? { signer: r.signer as Address } : {}),
      name: r.name,
      description: r.description,
      links: linksOf(r),
      ...(r.coverUrl ? { coverUrl: r.coverUrl } : {}),
      ...(r.message && r.signature ? { proof: { message: r.message, signature: r.signature as Hex } } : {}),
    }));
  }

  async countVersions(campaign: Address, since: Date): Promise<number> {
    const [row] = await this.db
      .select({ versions: count() })
      .from(t.campaignMetadataLog)
      .where(
        and(
          eq(t.campaignMetadataLog.campaign, campaign.toLowerCase()),
          gte(t.campaignMetadataLog.at, since),
          isNotNull(t.campaignMetadataLog.message) // not the arrival of a cover
        )
      );
    return row?.versions ?? 0;
  }
}

function linksOf(row: Record<LinkKind, string | null>): Links {
  return Object.fromEntries(LINK_KINDS.flatMap((kind) => (row[kind] ? [[kind, row[kind]]] : [])));
}

/** The state a row is in now, for the log. */
function logLine(row: typeof t.campaignMetadata.$inferSelect) {
  const { campaign, name, description, website, x, discord, coverUrl, signer, updatedAt, authIssuedAt } = row;
  return { campaign, name, description, website, x, discord, coverUrl, signer, at: updatedAt, issuedAt: authIssuedAt };
}
