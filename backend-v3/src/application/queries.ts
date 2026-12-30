/**
 * Read-side queries: compose stored aggregates with the domain's read-time
 * views (lazy-settlement aware) into shapes the DTO layer serialises.
 */

import { DomainError } from "../domain/errors.js";
import { cohortSharesOf, pendingRewardOf, refundableOf } from "../domain/projection.js";
import type {
  AccountActivityEntry,
  ActivityEntry,
  Address,
  CampaignMetadata,
  CampaignState,
  CohortState,
  TradeEntry,
} from "../domain/types.js";
import { visibleDetails } from "./metadata.js";
import type { CampaignQueryStore, MetadataStore, OrderStore } from "./ports.js";

export interface CampaignView {
  campaign: CampaignState;
  metadata: CampaignMetadata;
}

export interface ListedCampaign extends CampaignView {
  /** Σ Deposited during the last so many days (gross, includes later-refunded capital). */
  depositedWithin: Record<7 | 30 | 90, bigint>;
}

export interface CohortView {
  cohort: CohortState;
  /** Viewer-specific (zero when no account was supplied). */
  yourShares: bigint;
  yourClaimable: bigint;
}

export interface AccountCampaignPosition {
  campaign: CampaignState;
  metadata: CampaignMetadata;
  /** Refundable pool balance (settle-aware view, poolTotal-clamped). */
  refundable: bigint;
  /** Realised, unclaimed reward not attributed to a single cohort. */
  accrued: bigint;
  cohorts: { cohortId: number; shares: bigint; claimable: bigint }[];
  totalClaimable: bigint;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** A trade as its parties see it: one bought, the other sold. */
function tradeActivity(trade: TradeEntry, account: Address): AccountActivityEntry[] {
  const { id, campaign, cohortId, maker, taker, usdc, makerIsSeller, txHash, at } = trade;
  const parties = [
    { actor: makerIsSeller ? taker : maker, type: "buy" as const },
    { actor: makerIsSeller ? maker : taker, type: "sell" as const },
  ];
  return parties
    .filter((p) => p.actor === account)
    .map(({ actor, type }) => ({ id: `${id}-${type}`, campaign, type, actor, amount: usdc, cohortId, txHash, at }));
}

export class Queries {
  constructor(
    private readonly store: CampaignQueryStore,
    private readonly metadata: MetadataStore,
    private readonly orders: OrderStore,
    private readonly chainId: number
  ) {}

  async listCampaigns(now = new Date()): Promise<ListedCampaign[]> {
    const deposited = (days: number) => this.store.sumDepositsSince(new Date(now.getTime() - days * DAY_MS));
    const [campaigns, week, month, quarter] = await Promise.all([
      this.store.listCampaigns(this.chainId),
      deposited(7),
      deposited(30),
      deposited(90),
    ]);
    return Promise.all(
      campaigns.map(async (campaign) => ({
        campaign,
        metadata: await this.metadataOf(campaign),
        depositedWithin: {
          7: week.get(campaign.address) ?? 0n,
          30: month.get(campaign.address) ?? 0n,
          90: quarter.get(campaign.address) ?? 0n,
        },
      }))
    );
  }

  async getCampaign(address: Address): Promise<CampaignView> {
    const campaign = await this.store.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    return { campaign, metadata: await this.metadataOf(campaign) };
  }

  /** Cohorts of a campaign; viewer columns filled when `account` is given. */
  async getCohorts(address: Address, account?: Address): Promise<CohortView[]> {
    const campaign = await this.store.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    const cohorts = await this.store.listCohorts(address);
    if (!account) {
      return cohorts.map((cohort) => ({ cohort, yourShares: 0n, yourClaimable: 0n }));
    }

    const position = (await this.store.getPosition(address, account)) ?? {
      campaign: address,
      account,
      poolBalance: 0n,
      settledUpTo: 0,
      accruedReward: 0n,
    };
    const shareRows = await this.store.listSharesForAccount(address, account);
    const byId = new Map(shareRows.map((s) => [s.cohortId, s]));
    const refs = cohorts.map((c) => ({
      cohortId: c.cohortId,
      fractionRay: c.fractionRay,
      globalAccAtBirthRay: c.globalAccAtBirthRay,
    }));

    return cohorts.map((cohort) => {
      const materialised = byId.get(cohort.cohortId);
      return {
        cohort,
        yourShares: cohortSharesOf(position, materialised?.shares ?? 0n, refs, cohort.cohortId),
        yourClaimable: pendingRewardOf(position, materialised, refs, cohort, campaign.globalAccRay),
      };
    });
  }

  async campaignActivity(address: Address, limit: number): Promise<ActivityEntry[]> {
    const campaign = await this.store.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    return this.store.listActivityForCampaign(address, limit);
  }

  /** Newest first. Somebody who traded with themselves has bought and sold, so that trade is there twice. */
  async accountActivity(account: Address, limit: number): Promise<AccountActivityEntry[]> {
    const [activity, trades] = await Promise.all([
      this.store.listActivityForAccount(account, limit),
      this.orders.listTradesOf(account, limit),
    ]);
    return [...activity, ...trades.flatMap((t) => tradeActivity(t, account))]
      .sort((a, b) => b.at.getTime() - a.at.getTime())
      .slice(0, limit);
  }

  async accountClaimed(account: Address): Promise<bigint> {
    return this.store.sumClaimed(account);
  }

  async accountPositions(account: Address): Promise<AccountCampaignPosition[]> {
    const addresses = await this.store.listCampaignsForAccount(account);
    const out: AccountCampaignPosition[] = [];

    for (const address of addresses) {
      const campaign = await this.store.getCampaign(address);
      if (!campaign) continue;
      const position = (await this.store.getPosition(address, account)) ?? {
        campaign: address,
        account,
        poolBalance: 0n,
        settledUpTo: 0,
        accruedReward: 0n,
      };
      const cohorts = await this.store.listCohorts(address);
      const shareRows = await this.store.listSharesForAccount(address, account);
      const byId = new Map(shareRows.map((s) => [s.cohortId, s]));
      const refs = cohorts.map((c) => ({
        cohortId: c.cohortId,
        fractionRay: c.fractionRay,
        globalAccAtBirthRay: c.globalAccAtBirthRay,
      }));

      const perCohort = cohorts
        .map((cohort) => {
          const materialised = byId.get(cohort.cohortId);
          const shares = cohortSharesOf(position, materialised?.shares ?? 0n, refs, cohort.cohortId);
          const claimable = pendingRewardOf(position, materialised, refs, cohort, campaign.globalAccRay);
          return { cohortId: cohort.cohortId, shares, claimable };
        })
        .filter((c) => c.shares > 0n || c.claimable > 0n);

      const refundable = refundableOf(position, refs, campaign.currentCohort, campaign.poolTotal);
      const totalClaimable = position.accruedReward + perCohort.reduce((s, c) => s + c.claimable, 0n);

      if (refundable === 0n && totalClaimable === 0n && perCohort.length === 0) continue;

      out.push({
        campaign,
        metadata: await this.metadataOf(campaign),
        refundable,
        accrued: position.accruedReward,
        cohorts: perCohort,
        totalClaimable,
      });
    }
    return out;
  }

  private async metadataOf(campaign: CampaignState): Promise<CampaignMetadata> {
    return visibleDetails(campaign.address, await this.metadata.get(campaign.address), campaign.creator);
  }
}
