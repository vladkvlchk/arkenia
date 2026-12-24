/**
 * Application ports — every dependency the use cases need, expressed as
 * interfaces. Infrastructure implements these; domain knows none of them.
 */

import type {
  ActivityEntry,
  Address,
  CampaignState,
  ChainEvent,
  CohortState,
  DetailsLogLine,
  Hex,
  OrderIntent,
  PositionState,
  ShareState,
  SignedMessage,
  StoredMetadata,
  StoredOrder,
  TradeEntry,
} from "../domain/types.js";

// ─────────────────────────── projection (indexer writes) ───────────────────────────

export interface ProjectionStore {
  getCursor(chainId: number): Promise<bigint | null>;
  setCursor(chainId: number, block: bigint): Promise<void>;

  /** Insert the raw event exactly once. Returns false when already indexed (idempotent replay). */
  insertEventOnce(event: ChainEvent): Promise<boolean>;

  getCampaign(address: Address): Promise<CampaignState | null>;
  upsertCampaign(campaign: CampaignState): Promise<void>;
  listCampaignAddresses(chainId: number): Promise<Address[]>;

  getCohort(campaign: Address, cohortId: number): Promise<CohortState | null>;
  /** Sorted ascending by cohortId. */
  listCohorts(campaign: Address): Promise<CohortState[]>;
  upsertCohort(cohort: CohortState): Promise<void>;

  getPosition(campaign: Address, account: Address): Promise<PositionState | null>;
  upsertPosition(position: PositionState): Promise<void>;

  getShare(campaign: Address, cohortId: number, account: Address): Promise<ShareState | null>;
  listSharesForAccount(campaign: Address, account: Address): Promise<ShareState[]>;
  upsertShare(share: ShareState): Promise<void>;

  /** poolBalance > 0 OR any cohort shares > 0 — believer liveness check. */
  hasActiveHoldings(campaign: Address, account: Address): Promise<boolean>;

  insertActivity(entry: ActivityEntry): Promise<void>;

  // premarket projections (fills / cancels / bulk invalidation)
  getOrderByHash(campaign: Address, orderHash: Hex): Promise<StoredOrder | null>;
  updateOrderFill(campaign: Address, orderHash: Hex, filledShares: bigint, status: StoredOrder["status"]): Promise<void>;
  updateOrderStatus(campaign: Address, orderHash: Hex, status: StoredOrder["status"]): Promise<void>;
  setMinValidNonce(campaign: Address, maker: Address, nonce: bigint): Promise<void>;
  invalidateOpenOrdersBelow(campaign: Address, maker: Address, nonce: bigint): Promise<void>;
  insertTrade(trade: TradeEntry): Promise<void>;
}

/** One indexer batch == one transaction: all events + the cursor move, atomically. */
export interface ProjectionUnitOfWork {
  withTransaction<T>(fn: (store: ProjectionStore) => Promise<T>): Promise<T>;
}

// ─────────────────────────── read side (API queries) ───────────────────────────

export interface CampaignQueryStore {
  listCampaigns(chainId: number): Promise<CampaignState[]>;
  getCampaign(address: Address): Promise<CampaignState | null>;
  listCohorts(campaign: Address): Promise<CohortState[]>;
  listActivityForCampaign(campaign: Address, limit: number): Promise<ActivityEntry[]>;
  listActivityForAccount(account: Address, limit: number): Promise<ActivityEntry[]>;
  /** What was deposited into each campaign since then. Campaigns without a deposit are left out. */
  sumDepositsSince(since: Date): Promise<Map<Address, bigint>>;
  /** What the account has ever claimed, in all campaigns together. */
  sumClaimed(account: Address): Promise<bigint>;
  /** Campaigns where the account has a position row or any share row. */
  listCampaignsForAccount(account: Address): Promise<Address[]>;
  getPosition(campaign: Address, account: Address): Promise<PositionState | null>;
  listSharesForAccount(campaign: Address, account: Address): Promise<ShareState[]>;
  /** Everybody who has ever put money into the pool of a campaign, also those who have left. */
  listPositions(campaign: Address): Promise<PositionState[]>;
  /** All the shares of a campaign that somebody has. */
  listShares(campaign: Address): Promise<ShareState[]>;
  /** What each account has claimed in a campaign. Accounts that have claimed nothing are left out. */
  sumClaimedBy(campaign: Address): Promise<Map<Address, bigint>>;
}

export interface OrderStore {
  insertOrder(order: StoredOrder): Promise<void>;
  hasOrder(campaign: Address, orderHash: Hex): Promise<boolean>;
  /** Open orders for a campaign (optionally one cohort), newest first. */
  listOpenOrders(campaign: Address, cohortId?: number): Promise<StoredOrder[]>;
  /** Open orders of one maker in all campaigns, newest first. */
  listOpenOrdersOf(maker: Address): Promise<StoredOrder[]>;
  /** The orders that one maker has ever listed, whatever became of them, newest first. */
  listOrdersOf(maker: Address, limit: number): Promise<StoredOrder[]>;
  listOpenNonces(campaign: Address, maker: Address): Promise<bigint[]>;
  getMinValidNonce(campaign: Address, maker: Address): Promise<bigint>;
  listTrades(campaign: Address, cohortId: number | undefined, limit: number): Promise<TradeEntry[]>;
  /** Trades that the account took part in, on either side, newest first. */
  listTradesOf(account: Address, limit: number): Promise<TradeEntry[]>;
}

/** Every change is written together with its line in the log: both or neither. */
export interface MetadataStore {
  get(campaign: Address): Promise<StoredMetadata | null>;
  /**
   * Stores a newer version. False when a version at least as new is already there. The check and
   * the write are one step, so two updates arriving together cannot end with the older one.
   */
  put(meta: StoredMetadata, proof: SignedMessage): Promise<boolean>;
  /** Publishes an uploaded cover. False when it is no longer the one the campaign waits for. */
  attachCover(campaign: Address, digest: string, coverUrl: string): Promise<boolean>;
  /** The newest lines of the log, oldest of them first. */
  readLog(campaign: Address, limit: number): Promise<DetailsLogLine[]>;
  /** How many versions were signed and stored since then. */
  countVersions(campaign: Address, since: Date): Promise<number>;
}

// ─────────────────────────── chain access ───────────────────────────

export interface ChainSource {
  /** Latest chain head block number. */
  getHead(): Promise<bigint>;
  /**
   * Every indexed event emitted by `addresses` in [from, to] — the factory's CampaignCreated and
   * all campaign events — in a single getLogs call. Pass [factory, ...knownCampaigns].
   */
  getEvents(addresses: Address[], from: bigint, to: bigint): Promise<ChainEvent[]>;
  /** Block where the factory was deployed (start of history). */
  findFactoryDeployBlock(): Promise<bigint>;
}

/** Who owns a campaign, read at the head of the chain: it knows campaigns the indexer does not yet. */
export interface CampaignRegistry {
  /** The creator of a campaign our factory created, or null when the factory did not create it. */
  creatorOf(campaign: Address): Promise<Address | null>;
}

// ─────────────────────────── crypto verification ───────────────────────────

export interface OrderSignatureVerifier {
  /** EIP-712 order hash for the campaign's domain (name CampaignV4, version 1). */
  hashOrder(campaign: Address, order: OrderIntent): Hex;
  /** True when `signature` is the maker's signature over the order. */
  verifyOrder(campaign: Address, order: OrderIntent, signature: Hex): Promise<boolean>;
}

export interface PersonalSignVerifier {
  /**
   * True when `signature` is `account`'s EIP-191 signature over `message`. Covers ordinary
   * accounts and contract wallets (ERC-1271). Throws when the chain had to be asked and did not
   * answer: "cannot check" is not the same as "wrong signature".
   */
  verify(account: Address, message: string, signature: Hex): Promise<boolean>;
}

// ─────────────────────────── file storage ───────────────────────────

export interface FileStore {
  readonly enabled: boolean;
  /** Stores cover bytes, returns the public URL. */
  putCover(campaign: Address, bytes: Buffer, contentType: string): Promise<string>;
}

// ─────────────────────────── logging ───────────────────────────

export interface Logger {
  debug(obj: object | string, msg?: string): void;
  info(obj: object | string, msg?: string): void;
  warn(obj: object | string, msg?: string): void;
  error(obj: object | string, msg?: string): void;
}
