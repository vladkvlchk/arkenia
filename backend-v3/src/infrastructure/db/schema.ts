/**
 * Drizzle schema. Conventions:
 * - every address / hash column is lowercase text;
 * - every on-chain quantity is numeric(78,0) mapped to bigint (uint256-safe);
 * - blocks are int8 (bigint) — plenty for any EVM chain.
 */

import {
  bigint,
  bigserial,
  boolean,
  customType,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

/** uint256 ↔ bigint via Postgres numeric(78,0). */
const u256 = customType<{ data: bigint; driverData: string }>({
  dataType: () => "numeric(78,0)",
  fromDriver: (value) => BigInt(value),
  toDriver: (value) => value.toString(),
});

const addr = (name: string) => text(name);
const ts = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

export const indexerCursor = pgTable("indexer_cursor", {
  chainId: integer("chain_id").primaryKey(),
  lastBlock: bigint("last_block", { mode: "bigint" }).notNull(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const chainEvents = pgTable(
  "chain_events",
  {
    chainId: integer("chain_id").notNull(),
    txHash: text("tx_hash").notNull(),
    logIndex: integer("log_index").notNull(),
    campaign: addr("campaign").notNull(),
    eventName: text("event_name").notNull(),
    blockNumber: bigint("block_number", { mode: "bigint" }).notNull(),
    blockTime: ts("block_time").notNull(),
    args: jsonb("args").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.chainId, t.txHash, t.logIndex] }),
    index("chain_events_campaign_idx").on(t.campaign, t.blockNumber),
  ]
);

export const campaigns = pgTable(
  "campaigns",
  {
    address: addr("address").primaryKey(),
    chainId: integer("chain_id").notNull(),
    creator: addr("creator").notNull(),
    token: addr("token").notNull(),
    createdAt: ts("created_at").notNull(),
    createdBlock: bigint("created_block", { mode: "bigint" }).notNull(),
    poolTotal: u256("pool_total").notNull(),
    totalShares: u256("total_shares").notNull(),
    globalAccRay: u256("global_acc_ray").notNull(),
    rewardReserves: u256("reward_reserves").notNull(),
    currentCohort: integer("current_cohort").notNull(),
    lifetimeDeposited: u256("lifetime_deposited").notNull(),
    lifetimeReturned: u256("lifetime_returned").notNull(),
    believers: integer("believers").notNull(),
    poolClosed: boolean("pool_closed").notNull().default(false),
  },
  (t) => [index("campaigns_chain_idx").on(t.chainId, t.createdBlock)]
);

export const cohorts = pgTable(
  "cohorts",
  {
    campaign: addr("campaign").notNull(),
    cohortId: integer("cohort_id").notNull(),
    fractionRay: u256("fraction_ray").notNull(),
    totalShares: u256("total_shares").notNull(),
    accRay: u256("acc_ray").notNull(),
    globalAccAtBirthRay: u256("global_acc_at_birth_ray").notNull(),
    returned: u256("returned").notNull(),
    formedAt: ts("formed_at").notNull(),
    formedBlock: bigint("formed_block", { mode: "bigint" }).notNull(),
    formedTx: text("formed_tx").notNull(),
  },
  (t) => [primaryKey({ columns: [t.campaign, t.cohortId] })]
);

export const positions = pgTable(
  "positions",
  {
    campaign: addr("campaign").notNull(),
    account: addr("account").notNull(),
    poolBalance: u256("pool_balance").notNull(),
    settledUpTo: integer("settled_up_to").notNull(),
    accruedReward: u256("accrued_reward").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaign, t.account] }),
    index("positions_account_idx").on(t.account),
  ]
);

export const shares = pgTable(
  "shares",
  {
    campaign: addr("campaign").notNull(),
    cohortId: integer("cohort_id").notNull(),
    account: addr("account").notNull(),
    shares: u256("shares").notNull(),
    rewardDebt: u256("reward_debt").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.campaign, t.cohortId, t.account] }),
    index("shares_account_idx").on(t.campaign, t.account),
    index("shares_account_global_idx").on(t.account),
  ]
);

export const activity = pgTable(
  "activity",
  {
    id: text("id").primaryKey(), // `${txHash}-${logIndex}`
    campaign: addr("campaign").notNull(),
    type: text("type").notNull(),
    actor: addr("actor").notNull(),
    amount: u256("amount").notNull(),
    cohortId: integer("cohort_id"),
    txHash: text("tx_hash").notNull(),
    at: ts("at").notNull(),
  },
  (t) => [
    index("activity_campaign_idx").on(t.campaign, t.at),
    index("activity_actor_idx").on(t.actor, t.at),
  ]
);

export const orders = pgTable(
  "orders",
  {
    campaign: addr("campaign").notNull(),
    orderHash: text("order_hash").notNull(),
    maker: addr("maker").notNull(),
    isSell: boolean("is_sell").notNull(),
    cohortId: integer("cohort_id").notNull(),
    shareAmount: u256("share_amount").notNull(),
    usdcAmount: u256("usdc_amount").notNull(),
    nonce: u256("nonce").notNull(),
    deadline: u256("deadline").notNull(),
    accRay: u256("acc_ray").notNull(),
    signature: text("signature").notNull(),
    status: text("status").notNull(), // open | filled | cancelled | invalidated
    filledShares: u256("filled_shares").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.campaign, t.orderHash] }),
    index("orders_book_idx").on(t.campaign, t.cohortId, t.status),
    index("orders_maker_idx").on(t.campaign, t.maker, t.status),
  ]
);

export const makerNonces = pgTable(
  "maker_nonces",
  {
    campaign: addr("campaign").notNull(),
    maker: addr("maker").notNull(),
    minValidNonce: u256("min_valid_nonce").notNull(),
  },
  (t) => [primaryKey({ columns: [t.campaign, t.maker] })]
);

export const trades = pgTable(
  "trades",
  {
    id: text("id").primaryKey(), // `${txHash}-${logIndex}`
    campaign: addr("campaign").notNull(),
    cohortId: integer("cohort_id").notNull(),
    orderHash: text("order_hash").notNull(),
    maker: addr("maker").notNull(),
    taker: addr("taker").notNull(),
    shares: u256("shares").notNull(),
    usdc: u256("usdc").notNull(),
    makerIsSeller: boolean("maker_is_seller").notNull(),
    txHash: text("tx_hash").notNull(),
    at: ts("at").notNull(),
  },
  (t) => [index("trades_book_idx").on(t.campaign, t.cohortId, t.at)]
);

export const campaignMetadata = pgTable("campaign_metadata", {
  campaign: addr("campaign").primaryKey(),
  name: text("name").notNull(),
  description: text("description").notNull(),
  website: text("website"),
  x: text("x"),
  discord: text("discord"),
  coverUrl: text("cover_url"),
  updatedAt: ts("updated_at").notNull(),
  authIssuedAt: ts("auth_issued_at").notNull(),
  // Nullable: rows written before these columns existed have none of the three.
  signer: addr("signer"),
  coverDigest: text("cover_digest"),
  pendingCoverDigest: text("pending_cover_digest"),
});

/** What people say about a campaign. Rows stay, also those of comments that were taken away. */
export const comments = pgTable(
  "comments",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    campaign: addr("campaign").notNull(),
    author: addr("author").notNull(),
    body: text("body").notNull(),
    // Of a reply: the comment that began the thread, and the one that it answers.
    threadId: bigint("thread_id", { mode: "number" }),
    replyToId: bigint("reply_to_id", { mode: "number" }),
    // The number of rows in `comment_likes`, here to sort by.
    likes: integer("likes").notNull().default(0),
    createdAt: ts("created_at").notNull(),
    removedAt: ts("removed_at"),
    removedBy: addr("removed_by"),
    removedAs: text("removed_as"), // author | creator | moderator
  },
  (t) => [
    index("comments_campaign_idx").on(t.campaign, t.id),
    index("comments_thread_idx").on(t.threadId, t.id),
    index("comments_author_idx").on(t.author, t.createdAt),
  ]
);

export const commentLikes = pgTable(
  "comment_likes",
  {
    commentId: bigint("comment_id", { mode: "number" }).notNull(),
    account: addr("account").notNull(),
    createdAt: ts("created_at").notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.commentId, t.account] })]
);

/** What creators tell those who have put money in, with the signature that proves it. Rows are only ever added. */
export const campaignUpdates = pgTable(
  "campaign_updates",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    campaign: addr("campaign").notNull(),
    signer: addr("signer").notNull(),
    body: text("body").notNull(),
    createdAt: ts("created_at").notNull(),
    issuedAt: ts("issued_at").notNull(),
    message: text("message").notNull(),
    signature: text("signature").notNull(),
  },
  (t) => [
    index("campaign_updates_campaign_idx").on(t.campaign, t.id),
    // One that arrives twice at the same time is stored once.
    uniqueIndex("campaign_updates_issued_idx").on(t.campaign, t.signer, t.issuedAt),
  ]
);

export const sessions = pgTable("sessions", {
  tokenHash: text("token_hash").primaryKey(),
  account: addr("account").notNull(),
  // A signed message counts once.
  nonce: text("nonce").notNull().unique(),
  createdAt: ts("created_at").notNull(),
  expiresAt: ts("expires_at").notNull(),
});

/**
 * Every state `campaign_metadata` has been in, one row each. Rows are only ever added, and always in
 * the transaction that makes the change.
 */
export const campaignMetadataLog = pgTable(
  "campaign_metadata_log",
  {
    id: bigserial("id", { mode: "number" }).primaryKey(),
    campaign: addr("campaign").notNull(),
    at: ts("at").notNull(),
    issuedAt: ts("issued_at").notNull(),
    signer: addr("signer"),
    name: text("name").notNull(),
    description: text("description").notNull(),
    website: text("website"),
    x: text("x"),
    discord: text("discord"),
    coverUrl: text("cover_url"),
    // Null when the row records the arrival of a cover, which was signed for earlier, and on rows
    // that were copied here when the log was introduced.
    message: text("message"),
    signature: text("signature"),
  },
  (t) => [index("campaign_metadata_log_campaign_idx").on(t.campaign, t.id)]
);
