import { isOpen, type Campaign, type Cohort } from "@/entities/campaign";
import type { AccountPosition } from "@/lib/api/client";
import { sumTokens } from "@/shared/lib/format";

/** What an account has in one campaign. */
export interface Holding {
  address: `0x${string}`;
  name: string;
  coverUrl?: string;
  /** Empty as long as nobody has said. */
  status: string;
  /** Still in the pool. */
  refundable: number;
  /** One for each unit of money that was sent to work. */
  shares: number;
  claimable: number;
  rounds: Pick<Cohort, "index" | "yourShares" | "yourClaimable">[];
  /** The part of the claimable profit that belongs to no round any more. */
  accrued: number;
}

/** `campaign`: what else is known about it. The list of campaigns may still be on its way, or may not come at all. */
export function toHolding(position: AccountPosition, campaign?: Campaign): Holding {
  const { campaignAddress, campaignName, refundable, accrued, totalClaimable, cohorts } = position;
  return {
    address: campaignAddress,
    name: campaign?.name ?? campaignName,
    coverUrl: campaign?.coverUrl,
    status: campaign ? (isOpen(campaign) ? "Open" : "Closed") : "",
    refundable,
    shares: sumTokens(cohorts.map((c) => c.shares)),
    claimable: totalClaimable,
    rounds: cohorts.map((c) => ({ index: c.index, yourShares: c.shares, yourClaimable: c.claimable })),
    accrued,
  };
}
