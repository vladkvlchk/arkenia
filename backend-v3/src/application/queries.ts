/**
 * Read-side queries: compose stored aggregates with the domain's read-time
 * views (lazy-settlement aware) into shapes the DTO layer serialises.
 */

import { DomainError } from "../domain/errors.js";
import { claimableOf, holdingOf, stakeOf, type Holding } from "../domain/projection.js";
import type {
  AccountActivityEntry,
  ActivityEntry,
  Address,
  CampaignMetadata,
  CampaignState,
  CohortState,
  ShareState,
  StoredOrder,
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

export interface AccountCampaignPosition extends CampaignView {
  holding: Holding;
}

/** An account that has money in a campaign now: in the pool, or at work as shares. */
export interface Holder {
  account: Address;
  refundable: bigint;
  /** Shares of all rounds together. */
  shares: bigint;
  claimable: bigint;
  claimed: bigint;
}

export interface HoldersView {
  /** The largest ones. */
  holders: Holder[];
  total: number;
  /** How many of all the holders have money in the pool: the next round takes a part of it from each. */
  inPool: number;
  /** The money of all the holders together. */
  stake: bigint;
}

const DAY_MS = 24 * 60 * 60 * 1000;

const NEVER_DEPOSITED = { poolBalance: 0n, settledUpTo: 0, accruedReward: 0n };

/** Equal ones keep one order, or a list that is read again would jump. */
function largestFirst(a: Holder, b: Holder): number {
  const more = b.refundable + b.shares - (a.refundable + a.shares);
  if (more !== 0n) return more > 0n ? 1 : -1;
  return a.account < b.account ? -1 : 1;
}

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

const orderActivity = (o: StoredOrder): AccountActivityEntry => ({
  id: `${o.orderHash}-order`,
  campaign: o.campaign,
  type: "order",
  actor: o.maker,
  amount: o.usdcAmount,
  cohortId: Number(o.cohortId),
  at: o.createdAt,
});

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

    const { cohorts: held } = await this.holding(campaign, cohorts, account);
    const byId = new Map(held.map((c) => [c.cohortId, c]));
    return cohorts.map((cohort) => ({
      cohort,
      yourShares: byId.get(cohort.cohortId)?.shares ?? 0n,
      yourClaimable: byId.get(cohort.cohortId)?.claimable ?? 0n,
    }));
  }

  /** Who has money in the campaign now, the largest first. As many as the campaign's `believers`. */
  async holders(address: Address, limit: number): Promise<HoldersView> {
    const campaign = await this.store.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    const [cohorts, positions, shares, claimed] = await Promise.all([
      this.store.listCohorts(address),
      this.store.listPositions(address),
      this.store.listShares(address),
      this.store.sumClaimedBy(address),
    ]);
    const positionOf = new Map(positions.map((p) => [p.account, p]));
    const sharesOf = new Map<Address, ShareState[]>();
    for (const share of shares) {
      const own = sharesOf.get(share.account);
      if (own) own.push(share);
      else sharesOf.set(share.account, [share]);
    }

    const holders: Holder[] = [];
    let stake = 0n;
    for (const account of new Set([...positionOf.keys(), ...sharesOf.keys()])) {
      const holding = holdingOf(
        campaign,
        cohorts,
        positionOf.get(account) ?? NEVER_DEPOSITED,
        sharesOf.get(account) ?? []
      );
      const own = stakeOf(holding);
      if (own === 0n) continue;
      stake += own;
      holders.push({
        account,
        refundable: holding.refundable,
        shares: own - holding.refundable,
        claimable: claimableOf(holding),
        claimed: claimed.get(account) ?? 0n,
      });
    }
    return {
      holders: holders.sort(largestFirst).slice(0, limit),
      total: holders.length,
      inPool: holders.filter((h) => h.refundable > 0n).length,
      stake,
    };
  }

  async campaignActivity(address: Address, limit: number): Promise<ActivityEntry[]> {
    const campaign = await this.store.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    return this.store.listActivityForCampaign(address, limit);
  }

  /**
   * Newest first. Somebody who traded with themselves has bought and sold, so that trade is there twice.
   * Listed orders are only for those who ask: a site older than them needs a transaction in every line.
   */
  async accountActivity(
    account: Address,
    limit: number,
    { withOrders = false } = {}
  ): Promise<AccountActivityEntry[]> {
    const [activity, trades, orders] = await Promise.all([
      this.store.listActivityForAccount(account, limit),
      this.orders.listTradesOf(account, limit),
      withOrders ? this.orders.listOrdersOf(account, limit) : [],
    ]);
    return [...activity, ...trades.flatMap((t) => tradeActivity(t, account)), ...orders.map(orderActivity)]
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
      const holding = await this.holding(campaign, await this.store.listCohorts(address), account);
      if (stakeOf(holding) === 0n && claimableOf(holding) === 0n) continue;
      out.push({ campaign, metadata: await this.metadataOf(campaign), holding });
    }
    return out;
  }

  private async holding(campaign: CampaignState, cohorts: CohortState[], account: Address): Promise<Holding> {
    const [position, shares] = await Promise.all([
      this.store.getPosition(campaign.address, account),
      this.store.listSharesForAccount(campaign.address, account),
    ]);
    return holdingOf(campaign, cohorts, position ?? NEVER_DEPOSITED, shares);
  }

  private async metadataOf(campaign: CampaignState): Promise<CampaignMetadata> {
    return visibleDetails(campaign.address, await this.metadata.get(campaign.address), campaign.creator);
  }
}
