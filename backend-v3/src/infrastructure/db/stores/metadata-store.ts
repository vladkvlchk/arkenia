import { and, eq, sql } from "drizzle-orm";
import type { MetadataStore } from "../../../application/ports.js";
import type { Address, StoredMetadata } from "../../../domain/types.js";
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
      ...(r.coverUrl ? { coverUrl: r.coverUrl } : {}),
      updatedAt: r.updatedAt,
      issuedAt: r.authIssuedAt,
      ...(r.signer ? { signer: r.signer as Address } : {}),
      ...(r.coverDigest ? { coverDigest: r.coverDigest } : {}),
      ...(r.pendingCoverDigest ? { pendingCoverDigest: r.pendingCoverDigest } : {}),
    };
  }

  async put(meta: StoredMetadata): Promise<boolean> {
    const values = {
      campaign: meta.campaign.toLowerCase(),
      name: meta.name,
      description: meta.description,
      coverUrl: meta.coverUrl ?? null,
      updatedAt: meta.updatedAt,
      authIssuedAt: meta.issuedAt,
      signer: meta.signer?.toLowerCase() ?? null,
      coverDigest: meta.coverDigest ?? null,
      pendingCoverDigest: meta.pendingCoverDigest ?? null,
    };
    const written = await this.db
      .insert(t.campaignMetadata)
      .values(values)
      .onConflictDoUpdate({
        target: t.campaignMetadata.campaign,
        set: values,
        // Only a newer version may replace a stored one. The exception is a row signed by someone
        // who is not the campaign's angel (a re-org put another campaign at this address): its
        // timestamp means nothing to the real angel.
        setWhere: sql`${t.campaignMetadata.authIssuedAt} < excluded.auth_issued_at
          OR ${t.campaignMetadata.signer} <> excluded.signer`,
      })
      .returning({ campaign: t.campaignMetadata.campaign });
    return written.length > 0;
  }

  async attachCover(campaign: Address, digest: string, coverUrl: string): Promise<boolean> {
    const written = await this.db
      .update(t.campaignMetadata)
      .set({ coverUrl, coverDigest: digest, pendingCoverDigest: null, updatedAt: new Date() })
      .where(
        and(
          eq(t.campaignMetadata.campaign, campaign.toLowerCase()),
          eq(t.campaignMetadata.pendingCoverDigest, digest)
        )
      )
      .returning({ campaign: t.campaignMetadata.campaign });
    return written.length > 0;
  }
}
