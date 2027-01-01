/**
 * DTO mappers — the ONLY place bigints become display numbers. Shapes conform
 * to the frontend's presentational types (frontend/src/entities/campaign/types.ts
 * and entities/market/types.ts):
 *
 * - amounts are numbers in token units (formatUnits parity with the UI's toNum);
 * - `totalDeposited` = poolBalance + totalWithdrawn — the exact formula the UI
 *   derives from chain reads today, so wiring the API changes no displayed number
 *   (gross lifetime deposits are still tracked server-side, exposed as
 *   `lifetimeDeposited` for future product use);
 * - status: a campaign with no cohorts is "open", after the first deployment it
 *   is "returning". `poolClosed` says on its own whether the pool still takes
 *   deposits: closing the pool is not an end state, so it is not a status;
 * - premarket orders include the full signed struct (strings, uint256-safe) so a
 *   taker can call fillOrder without another round-trip.
 */

import { formatUnits } from "viem";
import type { CommentView, ThreadView } from "../../application/comments.js";
import type {
  AccountCampaignPosition,
  CampaignView,
  CohortView,
  HoldersView,
  ListedCampaign,
} from "../../application/queries.js";
import type { DetailsChange } from "../../domain/details-log.js";
import type { Update } from "../../domain/updates.js";
import type {
  AccountActivityEntry,
  CampaignMetadata,
  StoredMetadata,
  StoredOrder,
  TradeEntry,
} from "../../domain/types.js";
import { orderPrice } from "../../application/orders.js";
import { remainingShares } from "../../domain/order-rules.js";
import { claimableOf } from "../../domain/projection.js";

/** Parts of a whole are given with so many steps between 0 and 1. */
const PART_STEPS = 1_000_000n;

export function makeDto(tokenDecimals: number) {
  const n = (x: bigint) => Number(formatUnits(x, tokenDecimals));

  const campaign = ({ campaign: c, metadata }: CampaignView) => ({
    address: c.address,
    name: metadata.name,
    description: metadata.description,
    ...(metadata.coverUrl ? { coverUrl: metadata.coverUrl } : {}),
    creator: { address: c.creator },
    status: c.currentCohort === 0 ? ("open" as const) : ("returning" as const),
    poolClosed: c.poolClosed,
    poolBalance: n(c.poolTotal),
    totalDeposited: n(c.poolTotal + c.totalShares),
    totalWithdrawn: n(c.totalShares),
    totalReturned: n(c.lifetimeReturned),
    cohortCount: c.currentCohort,
    believers: c.believers,
    createdAt: c.createdAt.toISOString(),
    lifetimeDeposited: n(c.lifetimeDeposited),
  });

  const listedCampaign = (v: ListedCampaign) => ({
    ...campaign(v),
    depositedWithin: {
      7: n(v.depositedWithin[7]),
      30: n(v.depositedWithin[30]),
      90: n(v.depositedWithin[90]),
    },
  });

  const cohort = (v: CohortView) => ({
    campaignAddress: v.cohort.campaign,
    index: v.cohort.cohortId,
    formedAt: v.cohort.formedAt.toISOString(),
    totalShares: n(v.cohort.totalShares),
    returned: n(v.cohort.returned),
    yourShares: n(v.yourShares),
    yourClaimable: n(v.yourClaimable),
  });

  const activity = (a: AccountActivityEntry) => ({
    id: a.id,
    type: a.type,
    actor: a.actor,
    amount: n(a.amount),
    ...(a.cohortId !== undefined ? { cohortIndex: a.cohortId } : {}),
    ...("txHash" in a ? { txHash: a.txHash } : {}),
    at: a.at.toISOString(),
    campaignAddress: a.campaign,
  });

  const order = (o: StoredOrder) => ({
    id: o.orderHash,
    campaignAddress: o.campaign,
    cohortIndex: Number(o.cohortId),
    side: o.isSell ? ("ask" as const) : ("bid" as const),
    price: orderPrice(o),
    size: n(o.shareAmount),
    filled: n(o.filledShares),
    remaining: n(remainingShares(o)),
    status: o.status,
    maker: o.maker,
    placedAt: o.createdAt.toISOString(),
    deadline: new Date(Number(o.deadline) * 1000).toISOString(),
    /** Everything a taker needs for CampaignV4.fillOrder(order, signature, fillShares). */
    fill: {
      order: {
        maker: o.maker,
        isSell: o.isSell,
        cohortId: o.cohortId.toString(),
        shareAmount: o.shareAmount.toString(),
        usdcAmount: o.usdcAmount.toString(),
        nonce: o.nonce.toString(),
        deadline: o.deadline.toString(),
        accRay: o.accRay.toString(),
      },
      signature: o.signature,
    },
  });

  const trade = (t: TradeEntry) => ({
    id: t.id,
    // aggressor view: the taker bought when the maker was selling
    side: t.makerIsSeller ? ("bid" as const) : ("ask" as const),
    price: Number(t.usdc) / Number(t.shares),
    size: n(t.shares),
    at: t.at.toISOString(),
    cohortIndex: t.cohortId,
    maker: t.maker,
    taker: t.taker,
    txHash: t.txHash,
  });

  const bookLevel = (l: { price: number; size: bigint }) => ({ price: l.price, size: n(l.size) });

  const position = (p: AccountCampaignPosition) => ({
    campaignAddress: p.campaign.address,
    campaignName: p.metadata.name,
    status: p.campaign.currentCohort === 0 ? ("open" as const) : ("returning" as const),
    refundable: n(p.holding.refundable),
    accrued: n(p.holding.accrued),
    totalClaimable: n(claimableOf(p.holding)),
    cohorts: p.holding.cohorts.map((c) => ({
      index: c.cohortId,
      shares: n(c.shares),
      claimable: n(c.claimable),
    })),
  });

  const holders = (v: HoldersView) => ({
    total: v.total,
    inPool: v.inPool,
    holders: v.holders.map((h) => ({
      account: h.account,
      refundable: n(h.refundable),
      shares: n(h.shares),
      claimable: n(h.claimable),
      claimed: n(h.claimed),
      /** Of all the money that is in the campaign: from 0 to 1. */
      part: Number(((h.refundable + h.shares) * PART_STEPS) / v.stake) / Number(PART_STEPS),
    })),
  });

  const metadata = (m: CampaignMetadata & Partial<StoredMetadata>) => ({
    campaignAddress: m.campaign,
    name: m.name,
    description: m.description,
    // Always there, also without any: it tells a client that this server knows links.
    links: m.links,
    ...(m.coverUrl ? { coverUrl: m.coverUrl } : {}),
    updatedAt: m.updatedAt.toISOString(),
    // An update has to be signed with a later time than this one.
    ...(m.issuedAt ? { issuedAt: m.issuedAt.toISOString() } : {}),
    // The creator has signed a cover whose image has not been uploaded yet.
    coverPending: Boolean(m.pendingCoverDigest),
  });

  const detailsChange = (c: DetailsChange) => ({
    id: String(c.id),
    savedAt: c.savedAt.toISOString(),
    issuedAt: c.issuedAt.toISOString(),
    ...(c.signer ? { signer: c.signer } : {}),
    changed: c.changed,
    before: c.before,
    after: c.after,
    ...(c.proof ? { proof: c.proof } : {}),
  });

  const comment = ({ comment: c, byHolder, byCreator, liked, replyToAuthor }: CommentView) => ({
    id: String(c.id),
    createdAt: c.createdAt.toISOString(),
    // Of a comment that was taken away, neither its words nor its author are given out.
    ...(c.removedAs
      ? { removedBy: c.removedAs }
      : {
          author: c.author,
          byHolder,
          byCreator,
          body: c.body,
          likes: c.likes,
          liked,
          ...(replyToAuthor ? { replyTo: { id: String(c.replyToId), author: replyToAuthor } } : {}),
        }),
  });

  const thread = (t: ThreadView) => ({
    ...comment(t),
    replyCount: t.replyCount,
    replies: t.replies.map(comment),
  });

  const update = ({ id, createdAt, body, proof }: Update) => ({
    id: String(id),
    createdAt: createdAt.toISOString(),
    body,
    proof,
  });

  return {
    amount: n,
    campaign,
    listedCampaign,
    cohort,
    activity,
    order,
    trade,
    bookLevel,
    position,
    holders,
    metadata,
    detailsChange,
    comment,
    thread,
    update,
  };
}

export type Dto = ReturnType<typeof makeDto>;
