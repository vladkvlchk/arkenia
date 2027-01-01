/**
 * Domain model — pure types, no infrastructure imports.
 * All money/share quantities are raw on-chain integers (bigint, token base units).
 * Conversion to display numbers happens only at the presentation edge.
 */

import type { Links } from "./links.js";

export type Address = `0x${string}`;
export type Hex = `0x${string}`;

/** Normalized on-chain event, ordered by (blockNumber, logIndex). */
export interface ChainEventBase {
  chainId: number;
  blockNumber: bigint;
  blockTime: Date;
  txHash: Hex;
  logIndex: number;
}

export type ChainEvent = ChainEventBase &
  (
    | { name: "CampaignCreated"; campaign: Address; creator: Address; token: Address }
    | { name: "Deposited"; campaign: Address; believer: Address; amount: bigint }
    | { name: "Refunded"; campaign: Address; believer: Address; amount: bigint }
    | { name: "Withdrawn"; campaign: Address; cohortId: bigint; amount: bigint; fractionRay: bigint }
    | { name: "FundsReturned"; campaign: Address; cohortId: bigint; amount: bigint }
    | { name: "FundsReturnedToAll"; campaign: Address; amount: bigint }
    | { name: "Claimed"; campaign: Address; believer: Address; amount: bigint }
    | { name: "Settled"; campaign: Address; user: Address; uptoCohort: bigint }
    | {
        name: "SharesTransferred";
        campaign: Address;
        cohortId: bigint;
        from: Address;
        to: Address;
        amount: bigint;
      }
    | {
        name: "OrderFilled";
        campaign: Address;
        orderHash: Hex;
        maker: Address;
        taker: Address;
        cohortId: bigint;
        shares: bigint;
        usdc: bigint;
        makerIsSeller: boolean;
      }
    | { name: "OrderCancelled"; campaign: Address; orderHash: Hex; maker: Address }
    | { name: "OrdersInvalidated"; campaign: Address; maker: Address; minValidNonce: bigint }
    | { name: "PoolClosed"; campaign: Address }
  );

export type ChainEventName = ChainEvent["name"];

/** Mirror of a campaign's global accounting state. */
export interface CampaignState {
  address: Address;
  chainId: number;
  creator: Address;
  token: Address;
  createdAt: Date;
  createdBlock: bigint;
  /** Refundable pool (contract `poolTotal`). */
  poolTotal: bigint;
  /** Lifetime deployed == Σ cohort share supplies (contract `totalShares`). */
  totalShares: bigint;
  /** Contract `globalAccRay` — uniform per-share reward accumulator. */
  globalAccRay: bigint;
  /** Contract `rewardReserves` — returned but unclaimed USDC. */
  rewardReserves: bigint;
  currentCohort: number;
  /** Σ Deposited (gross, includes later-refunded capital). */
  lifetimeDeposited: bigint;
  /** Σ FundsReturned + FundsReturnedToAll. */
  lifetimeReturned: bigint;
  /** Accounts currently holding pool balance or cohort shares. */
  believers: number;
  /** The creator closed the pool (contract `poolClosed`): it takes no new deposits, for good. */
  poolClosed: boolean;
}

export interface CohortState {
  campaign: Address;
  /** 1-based, matches on-chain cohortId. */
  cohortId: number;
  fractionRay: bigint;
  totalShares: bigint;
  /** Contract `cohortAccRay[n]` — targeted per-share accumulator. */
  accRay: bigint;
  /** Contract `globalAccAtBirthRay[n]`. */
  globalAccAtBirthRay: bigint;
  /** Lifetime USDC attributed to this cohort (targeted + uniform since birth). */
  returned: bigint;
  formedAt: Date;
  formedBlock: bigint;
  formedTx: Hex;
}

/** Mirror of a believer's per-campaign pool accounting (contract `_poolBalance` / `settledUpTo`). */
export interface PositionState {
  campaign: Address;
  account: Address;
  /** Raw un-settled pool balance mirror. */
  poolBalance: bigint;
  settledUpTo: number;
  /** Realised, unclaimed reward (contract `_accruedReward`). */
  accruedReward: bigint;
}

/** Mirror of `_cohortShares[n][user]` + `_rewardDebt[n][user]`. */
export interface ShareState {
  campaign: Address;
  cohortId: number;
  account: Address;
  shares: bigint;
  rewardDebt: bigint;
}

/**
 * Activity types the UI understands (frontend entities/campaign/types.ts).
 * `close`: the creator closed the pool; its amount is always 0.
 */
export type ActivityType = "deposit" | "withdraw" | "return" | "claim" | "refund" | "close";

export interface ActivityEntry<Type = ActivityType> {
  /** `${txHash}-${logIndex}` — stable, idempotent id. */
  id: string;
  campaign: Address;
  type: Type;
  actor: Address;
  amount: bigint;
  cohortId?: number;
  txHash: Hex;
  at: Date;
}

/**
 * What an account did: the above, and on the premarket the shares that it bought and sold, by what was
 * paid, and the orders that it listed, by what it asks or offers for all the shares. An order is
 * signed, not sent, so it has no transaction.
 */
export type AccountActivityEntry =
  | ActivityEntry<ActivityType | "buy" | "sell">
  | Omit<ActivityEntry<"order">, "txHash">;

/** A signed premarket order as submitted to the order store (intent only — never funds). */
export interface OrderIntent {
  maker: Address;
  isSell: boolean;
  cohortId: bigint;
  shareAmount: bigint;
  usdcAmount: bigint;
  nonce: bigint;
  deadline: bigint;
  /**
   * What a share of the cohort had been paid when this was signed: contract `cohortAccRay[n] + globalAccRay`. The
   * next payout to the cohort moves that on, and from then on `fillOrder` refuses the order.
   */
  accRay: bigint;
}

export type OrderStatus = "open" | "filled" | "cancelled" | "invalidated";

export interface StoredOrder extends OrderIntent {
  orderHash: Hex;
  campaign: Address;
  signature: Hex;
  status: OrderStatus;
  filledShares: bigint;
  createdAt: Date;
}

export interface TradeEntry {
  id: string;
  campaign: Address;
  cohortId: number;
  orderHash: Hex;
  maker: Address;
  taker: Address;
  shares: bigint;
  usdc: bigint;
  makerIsSeller: boolean;
  txHash: Hex;
  at: Date;
}

/** What a campaign says about itself. The contract keeps none of it on-chain. */
export interface Details {
  name: string;
  description: string;
  links: Links;
  coverUrl?: string;
}

/** Details of a campaign as everyone sees them. */
export interface CampaignMetadata extends Details {
  campaign: Address;
  updatedAt: Date;
}

/** The details as stored: what everyone sees, plus what is needed to check and to finish them. */
export interface StoredMetadata extends CampaignMetadata {
  /** `issuedAt` of the signature behind this version. An update has to be newer than this. */
  issuedAt: Date;
  /** The account that signed this version. Missing on rows written before it was recorded. */
  signer?: Address;
  /** SHA-256 of the image behind `coverUrl`. */
  coverDigest?: string;
  /** SHA-256 the creator has signed, whose image has not arrived yet. */
  pendingCoverDigest?: string;
}

/** Proof that somebody approved a text: anyone can check it without trusting this server. */
export interface SignedMessage {
  /** Word for word as it was signed. */
  message: string;
  signature: Hex;
}

/** One line of the log of a campaign's details: what everyone saw from `at` on. */
export interface DetailsLogLine extends Details {
  id: number;
  at: Date;
  /** `issuedAt` of the signature in force. A cover that arrives later has that of its text. */
  issuedAt: Date;
  /** Missing on lines written before it was recorded. */
  signer?: Address;
  /** Missing when the line records the arrival of a cover, and on lines older than the log. */
  proof?: SignedMessage;
}
