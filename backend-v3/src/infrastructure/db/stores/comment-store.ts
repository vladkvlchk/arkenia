import {
  and,
  asc,
  count,
  desc,
  eq,
  exists,
  gt,
  gte,
  inArray,
  isNull,
  lt,
  lte,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type {
  CommentFilter,
  CommentOrder,
  CommentStore,
  FoundComment,
  NewComment,
} from "../../../application/ports.js";
import type { Comment, Remover } from "../../../domain/comments.js";
import type { Address } from "../../../domain/types.js";
import type { DbHandle } from "../client.js";
import { oneAtATime } from "../one-at-a-time.js";
import * as t from "../schema.js";

const c = t.comments;
const answered = alias(t.comments, "answered");
const reply = alias(t.comments, "reply");

type Row = typeof c.$inferSelect;

/** Whoever has money in the pool or shares of any round: the same people that `believers` counts. */
const BY_HOLDER = sql<boolean>`(
  exists (select 1 from ${t.positions} where ${t.positions.campaign} = ${c.campaign}
    and ${t.positions.account} = ${c.author} and ${t.positions.poolBalance} > 0)
  or exists (select 1 from ${t.shares} where ${t.shares.campaign} = ${c.campaign}
    and ${t.shares.account} = ${c.author} and ${t.shares.shares} > 0))`;

/** What a creator takes away leaves a trace. */
const LEAVES_A_TRACE = or(isNull(c.removedAs), eq(c.removedAs, "creator"));

const NEXT: Record<CommentOrder, (after: Pick<Comment, "id" | "likes">) => SQL | undefined> = {
  newest: ({ id }) => lt(c.id, id),
  oldest: ({ id }) => gt(c.id, id),
  top: ({ id, likes }) => or(lt(c.likes, likes), and(eq(c.likes, likes), lt(c.id, id))),
};

const ORDER: Record<CommentOrder, SQL[]> = {
  newest: [desc(c.id)],
  oldest: [asc(c.id)],
  top: [desc(c.likes), desc(c.id)],
};

export class DrizzleCommentStore implements CommentStore {
  constructor(private readonly db: DbHandle) {}

  async listThreads(
    filter: CommentFilter,
    order: CommentOrder,
    limit: number,
    after?: Pick<Comment, "id" | "likes">
  ): Promise<FoundComment[]> {
    const isAnswered = exists(
      this.db
        .select({ id: reply.id })
        .from(reply)
        .where(and(eq(reply.threadId, c.id), isNull(reply.removedAs)))
    );
    const rows = await this.found(filter.viewer)
      .where(
        and(
          eq(c.campaign, filter.campaign),
          isNull(c.threadId),
          or(LEAVES_A_TRACE, isAnswered),
          byWhom(filter),
          after && NEXT[order](after)
        )
      )
      .orderBy(...ORDER[order])
      .limit(limit);
    return rows.map(toFound);
  }

  async listFirstReplies(filter: CommentFilter, threads: number[], limit: number) {
    if (threads.length === 0) return [];
    const placed = this.db
      .select({
        id: c.id,
        place: sql<number>`row_number() over (partition by ${c.threadId} order by ${c.id})`.as("place"),
        replyCount: sql<number>`count(*) over (partition by ${c.threadId})`.as("reply_count"),
      })
      .from(c)
      .where(and(inArray(c.threadId, threads), LEAVES_A_TRACE, byWhom(filter)))
      .as("placed");
    const rows = await this.db
      .select({ ...fields(filter.viewer), replyCount: placed.replyCount })
      .from(c)
      .innerJoin(placed, eq(placed.id, c.id))
      .leftJoin(answered, eq(answered.id, c.replyToId))
      .where(lte(placed.place, limit))
      .orderBy(asc(c.id));
    return rows.map((row) => ({ ...toFound(row), replyCount: Number(row.replyCount) }));
  }

  async listReplies(filter: CommentFilter, thread: number, limit: number, after = 0): Promise<FoundComment[]> {
    const rows = await this.found(filter.viewer)
      .where(and(eq(c.threadId, thread), LEAVES_A_TRACE, byWhom(filter), gt(c.id, after)))
      .orderBy(asc(c.id))
      .limit(limit);
    return rows.map(toFound);
  }

  async countReadable(campaign: Address): Promise<number> {
    return this.count(and(eq(c.campaign, campaign), isNull(c.removedAs)));
  }

  async get(id: number): Promise<Comment | null> {
    const [row] = await this.db.select().from(c).where(eq(c.id, id));
    return row ? toComment(row) : null;
  }

  async findSame(comment: Omit<NewComment, "createdAt">, since: Date): Promise<Comment | null> {
    const { campaign, author, body, replyToId } = comment;
    const [row] = await this.db
      .select()
      .from(c)
      .where(
        and(
          eq(c.author, author),
          gte(c.createdAt, since),
          eq(c.campaign, campaign),
          eq(c.body, body),
          replyToId === undefined ? isNull(c.replyToId) : eq(c.replyToId, replyToId),
          isNull(c.removedAs)
        )
      )
      .limit(1);
    return row ? toComment(row) : null;
  }

  async add(comment: NewComment): Promise<Comment> {
    const [row] = await this.db.insert(c).values(comment).returning();
    return toComment(row!);
  }

  oneAtATime<T>(campaign: Address, author: Address, write: (comments: CommentStore) => Promise<T>): Promise<T> {
    return oneAtATime(this.db, [`comments in ${campaign}`, `comments by ${author}`], (tx) =>
      write(new DrizzleCommentStore(tx))
    );
  }

  async remove(id: number, by: Address, as: Remover): Promise<void> {
    await this.db
      .update(c)
      .set({ removedAt: new Date(), removedBy: by, removedAs: as })
      .where(and(eq(c.id, id), isNull(c.removedAs)));
  }

  async like(id: number, account: Address, isLiked: boolean): Promise<number> {
    return this.db.transaction(async (tx) => {
      const likes = t.commentLikes;
      const changed = isLiked
        ? await tx.insert(likes).values({ commentId: id, account }).onConflictDoNothing().returning()
        : await tx
            .delete(likes)
            .where(and(eq(likes.commentId, id), eq(likes.account, account)))
            .returning();
      const [row] = await tx
        .update(c)
        .set({ likes: sql`${c.likes} + ${isLiked ? changed.length : -changed.length}` })
        .where(eq(c.id, id))
        .returning({ likes: c.likes });
      return row?.likes ?? 0;
    });
  }

  async countBy(author: Address, since: Date): Promise<number> {
    return this.count(and(eq(c.author, author), gte(c.createdAt, since)));
  }

  async countIn(campaign: Address, since: Date): Promise<number> {
    return this.count(and(eq(c.campaign, campaign), gte(c.createdAt, since)));
  }

  private found(viewer?: Address) {
    return this.db.select(fields(viewer)).from(c).leftJoin(answered, eq(answered.id, c.replyToId)).$dynamic();
  }

  private async count(where: SQL | undefined): Promise<number> {
    const [row] = await this.db.select({ n: count() }).from(c).where(where);
    return row?.n ?? 0;
  }
}

function fields(viewer?: Address) {
  return {
    comment: c,
    byHolder: BY_HOLDER,
    liked: viewer
      ? sql<boolean>`exists (select 1 from ${t.commentLikes}
          where ${t.commentLikes.commentId} = ${c.id} and ${t.commentLikes.account} = ${viewer})`
      : sql<boolean>`false`,
    // Of a comment that was taken away, its author is not given out: not by the replies to it either.
    replyToAuthor: sql<string | null>`case when ${answered.removedAs} is null then ${answered.author} end`,
  };
}

const byWhom = ({ holdersOnly, creator }: CommentFilter): SQL | undefined =>
  holdersOnly ? or(BY_HOLDER, eq(c.author, creator)) : undefined;

function toFound(row: {
  comment: Row;
  byHolder: boolean;
  liked: boolean;
  replyToAuthor: string | null;
}): FoundComment {
  return {
    comment: toComment(row.comment),
    byHolder: row.byHolder,
    liked: row.liked,
    ...(row.replyToAuthor ? { replyToAuthor: row.replyToAuthor as Address } : {}),
  };
}

function toComment(row: Row): Comment {
  return {
    id: row.id,
    campaign: row.campaign as Address,
    author: row.author as Address,
    body: row.body,
    ...(row.threadId !== null ? { threadId: row.threadId } : {}),
    ...(row.replyToId !== null ? { replyToId: row.replyToId } : {}),
    likes: row.likes,
    createdAt: row.createdAt,
    ...(row.removedAs ? { removedAs: row.removedAs as Remover } : {}),
  };
}
