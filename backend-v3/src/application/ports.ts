/**
 * Application ports — every dependency the use cases need, expressed as
 * interfaces. Infrastructure implements these; domain knows none of them.
 */

import type { Comment, Remover } from "../domain/comments.js";
import type { Session, SignIn } from "../domain/session.js";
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
import type { Update } from "../domain/updates.js";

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
  /**
   * Open orders for a campaign (optionally one cohort), newest first. Here and below, an order is open only until
   * its cohort is paid: then `fillOrder` refuses it, whatever its status says.
   */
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

export type NewComment = Omit<Comment, "id" | "likes" | "removedAs">;

export type CommentOrder = "newest" | "oldest" | "top";

/** Which comments of a campaign somebody reads. */
export interface CommentFilter {
  campaign: Address;
  /** Only what those with money in the campaign say, and `creator`, who answers them. */
  holdersOnly: boolean;
  creator: Address;
  /** Whose likes to point out. */
  viewer?: Address;
}

/** A comment, with what has to be looked up beside it. */
export interface FoundComment {
  comment: Comment;
  /** Its author has money in the campaign now. */
  byHolder: boolean;
  /** The viewer likes it. */
  liked: boolean;
  /** Who wrote the comment that this one answers. */
  replyToAuthor?: Address;
}

export interface CommentStore {
  /**
   * The comments that begin a thread. One that was taken away is among them if the creator did it, or if somebody
   * has answered it.
   */
  listThreads(
    filter: CommentFilter,
    order: CommentOrder,
    limit: number,
    after?: Pick<Comment, "id" | "likes">
  ): Promise<FoundComment[]>;
  /** The first replies of each of these threads, oldest first. `replyCount` is how many the thread has. */
  listFirstReplies(
    filter: CommentFilter,
    threads: number[],
    limit: number
  ): Promise<(FoundComment & { replyCount: number })[]>;
  /** The replies of one thread, oldest first. */
  listReplies(filter: CommentFilter, thread: number, limit: number, after?: number): Promise<FoundComment[]>;
  /** Comments and replies that can be read. */
  countReadable(campaign: Address): Promise<number>;

  get(id: number): Promise<Comment | null>;
  /** The same words by the same author in the same place, written since then and still there. */
  findSame(comment: Omit<NewComment, "createdAt">, since: Date): Promise<Comment | null>;
  add(comment: NewComment): Promise<Comment>;
  /**
   * Runs `write` while nobody else writes as this author or in this campaign, so what it has counted is still true
   * when it adds. All of it is kept, or nothing.
   */
  oneAtATime<T>(campaign: Address, author: Address, write: (comments: CommentStore) => Promise<T>): Promise<T>;
  remove(id: number, by: Address, as: Remover): Promise<void>;
  /** Gives or takes back the like of an account, and says how many there are now. */
  like(id: number, account: Address, isLiked: boolean): Promise<number>;

  /** How many an account has written since then, also those that were taken away. */
  countBy(author: Address, since: Date): Promise<number>;
  countIn(campaign: Address, since: Date): Promise<number>;
}

export type NewUpdate = Omit<Update, "id">;

/** Updates are only ever added. */
export interface UpdateStore {
  /** Those that this account has signed, newest first. `before` is the last one of the page before. */
  list(campaign: Address, signer: Address, limit: number, before?: number): Promise<Update[]>;
  /** The same words of the same signer, taken since then. */
  findSame(update: Pick<Update, "campaign" | "signer" | "body">, since: Date): Promise<Update | null>;
  countSince(campaign: Address, since: Date): Promise<number>;
  /** Null when the signer has an update from the same moment there already. */
  add(update: NewUpdate): Promise<Update | null>;
  /** Runs `write` while nobody else writes in this campaign, so what it has counted is still true when it adds. */
  oneAtATime<T>(campaign: Address, write: (updates: UpdateStore) => Promise<T>): Promise<T>;
}

export interface SessionStore {
  /** Keeps a new session. False when there has been one with its nonce. */
  add(session: Session): Promise<boolean>;
  find(tokenHash: string): Promise<Session | null>;
  /** Ends a session. It stays known until `forget`, so that its message cannot begin another one. */
  end(tokenHash: string, at: Date): Promise<void>;
  /** Forgets the sessions that ended before then. */
  forget(endedBefore: Date): Promise<void>;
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
  /**
   * True when `fillOrder` would take `signature` for the maker's: made with the maker's key, or accepted by the maker's
   * contract wallet (ERC-1271). Throws when the chain had to be asked and did not answer.
   */
  verifyOrder(campaign: Address, order: OrderIntent, signature: Hex): Promise<boolean>;
}

export interface PersonalSignVerifier {
  /**
   * True when `signature` is `account`'s EIP-191 signature over `message`. Covers ordinary
   * accounts and contract wallets (ERC-1271), also those not deployed yet (ERC-6492). Throws when
   * the chain had to be asked and did not answer: "cannot check" is not the same as "wrong
   * signature".
   */
  verify(account: Address, message: string, signature: Hex): Promise<boolean>;
}

export interface SignInReader {
  /** What an EIP-4361 message says, or null when it is not one, or says more than we would check. */
  read(message: string): SignIn | null;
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
