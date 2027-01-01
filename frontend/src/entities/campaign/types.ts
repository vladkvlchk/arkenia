/**
 * Presentational domain model for CampaignV4 (pool → cohorts → returns).
 * Amounts are display numbers in token units.
 * TODO(onchain): map indexer/contract reads onto these shapes.
 */

import type { Links } from "./links";

export type CampaignStatus = "open" | "returning" | "closed";

export interface AccountRef {
  address: `0x${string}`;
  /** Optional human name (e.g. a basename). Address stays the source of truth. */
  label?: string;
}

export interface Campaign {
  address: `0x${string}`;
  name: string;
  description: string;
  creator: AccountRef;
  status: CampaignStatus;
  /**
   * The creator has closed the pool for good: it takes no new deposits. Refunds, withdrawals,
   * returns, claims and the premarket keep working. Not a status: a closed pool can still be returning.
   */
  poolClosed: boolean;
  /** Refundable, un-deployed deposits currently in the pool. */
  poolBalance: number;
  /** Lifetime deposits. */
  totalDeposited: number;
  /** Capital deployed by the creator = sum of cohort share supplies. */
  totalWithdrawn: number;
  /** Profit returned to cohorts so far. Undefined where the server does not know the campaign, as for the next one. */
  totalReturned?: number;
  cohortCount: number;
  /** Accounts that have money here now. Only the server counts them: undefined until it knows the campaign. */
  believers?: number;
  /** Empty until the server knows the campaign: the chain does not say when. */
  createdAt: string;
  coverUrl?: string;
  /** Only the campaign's own page asks for them. Undefined until the server, if it knows links at all, has said it. */
  links?: Links;
  /** What was deposited during the last so many days. Only the server knows it. */
  depositedWithin?: Record<"7" | "30" | "90", number>;
}

export interface Cohort {
  campaignAddress: `0x${string}`;
  /** 1-based display index — "Cohort #3". */
  index: number;
  formedAt: string;
  /** Share supply == token amount withdrawn when the cohort was minted. */
  totalShares: number;
  /** Total returned to this cohort so far. */
  returned: number;
  /** Viewer's holdings; 0 when not a member. Without a wallet it is undefined, and until the network has said it. */
  yourShares?: number;
  /** Viewer's unclaimed rewards in this cohort, without what belongs to none (see `accrued` of useCohortsView). */
  yourClaimable?: number;
}

/** A cohort as the network itself tells of it. */
export interface LiveCohort extends Cohort {
  /**
   * What a share has been paid so far, as the contract counts it: in USDC, times 10^27. It only grows. An order for
   * the cohort is signed for this number, and the contract refuses the order once the number has changed.
   */
  accRay: bigint;
}

/**
 * `close`: the creator closed the pool (no amount). The last three are of the premarket, and only told about an
 * account, never about a campaign: `buy` and `sell` when shares changed hands, `order` when it put an order up.
 */
export type ActivityType = "deposit" | "withdraw" | "return" | "claim" | "refund" | "close" | "buy" | "sell" | "order";

export interface ActivityItem {
  id: string;
  type: ActivityType;
  actor: `0x${string}`;
  amount: number;
  /** Present for cohort-scoped events (withdraw mints, returns, claims). */
  cohortIndex?: number;
  /** An order has none: it is signed, not sent. */
  txHash?: `0x${string}`;
  at: string;
}
