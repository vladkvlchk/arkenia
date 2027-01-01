/**
 * Comments under a campaign. Anybody with a wallet may write one, holders are marked, and what the creator takes
 * away leaves a trace: these are the words that believers warn each other with.
 */

import { COMMENT_MAX, removerOf, type Comment, type Remover } from "../domain/comments.js";
import { DomainError } from "../domain/errors.js";
import { readableText } from "../domain/text.js";
import type { Address, CampaignState } from "../domain/types.js";
import type {
  CampaignQueryStore,
  CommentFilter,
  CommentOrder,
  CommentStore,
  FoundComment,
  Logger,
} from "./ports.js";

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;

/** How much one account may write. */
export const PER_MINUTE = 5;
export const PER_DAY = 50;
/**
 * How much a campaign takes in an hour. Another wallet costs nothing, so the limits above do not stop a flood.
 * Money in the campaign does cost something: its holders and its creator can always write.
 */
export const PER_CAMPAIGN_HOUR = 300;

/** For how long the same words in the same place are the same comment, sent again because the answer was lost. */
const SAME_FOR_MS = 10 * MINUTE_MS;

/** How many replies come together with the comment that they answer. */
export const FIRST_REPLIES = 3;

export interface CommentView extends FoundComment {
  byCreator: boolean;
}

export interface ThreadView extends CommentView {
  /** The first ones. */
  replies: CommentView[];
  replyCount: number;
}

export interface Reader {
  holdersOnly: boolean;
  viewer?: Address;
}

export class Comments {
  constructor(
    private readonly campaigns: CampaignQueryStore,
    private readonly comments: CommentStore,
    private readonly moderators: readonly Address[],
    private readonly log: Logger
  ) {}

  /** `next` is the cursor of the page after this one. */
  async threads(
    address: Address,
    { order, limit, cursor, ...reader }: Reader & { order: CommentOrder; limit: number; cursor?: string }
  ): Promise<{ threads: ThreadView[]; total: number; next?: string }> {
    const filter = this.filter(await this.campaign(address), reader);
    const [found, total] = await Promise.all([
      this.comments.listThreads(filter, order, limit + 1, cursor === undefined ? undefined : readCursor(cursor)),
      this.comments.countReadable(address),
    ]);
    const page = found.slice(0, limit);
    const replies = await this.comments.listFirstReplies(
      filter,
      page.map(({ comment }) => comment.id),
      FIRST_REPLIES
    );
    const threads = page.map((thread) => {
      const own = replies.filter(({ comment }) => comment.threadId === thread.comment.id);
      return {
        ...view(thread, filter.creator),
        replies: own.map((reply) => view(reply, filter.creator)),
        replyCount: own[0]?.replyCount ?? 0,
      };
    });
    const last = page.at(-1);
    return { threads, total, ...(last && found.length > limit ? { next: cursorOf(last.comment) } : {}) };
  }

  /** The replies to a comment that come after one of them. */
  async replies(
    id: number,
    { limit, after, ...reader }: Reader & { limit: number; after?: number }
  ): Promise<{ replies: CommentView[]; next?: number }> {
    const thread = await this.comments.get(id);
    if (!thread || thread.threadId !== undefined) throw gone();
    const filter = this.filter(await this.campaign(thread.campaign), reader);
    const found = await this.comments.listReplies(filter, id, limit + 1, after);
    const page = found.slice(0, limit);
    const last = page.at(-1);
    return {
      replies: page.map((reply) => view(reply, filter.creator)),
      ...(last && found.length > limit ? { next: last.comment.id } : {}),
    };
  }

  async post(address: Address, author: Address, typed: string, replyTo?: number): Promise<CommentView> {
    const { creator } = await this.campaign(address);
    const body = readableText(typed);
    if (body === "" || body.length > COMMENT_MAX) {
      throw new DomainError("invalid_comment", `a comment has 1 to ${COMMENT_MAX} characters`);
    }
    const answered = replyTo === undefined ? undefined : await this.readable(replyTo);
    if (answered && answered.campaign !== address) throw gone();

    const byHolder = await this.isHolder(address, author);
    const written = {
      campaign: address,
      author,
      body,
      ...(answered ? { threadId: answered.threadId ?? answered.id, replyToId: answered.id } : {}),
    };
    const { comment, isNew } = await this.comments.oneAtATime(address, author, async (comments) => {
      const same = await comments.findSame(written, new Date(Date.now() - SAME_FOR_MS));
      if (same) return { comment: same, isNew: false };
      await checkPace(comments, address, author, byHolder || author === creator);
      return { comment: await comments.add({ ...written, createdAt: new Date() }), isNew: true };
    });
    if (isNew) this.log.info({ campaign: address, author, comment: comment.id }, "comment written");
    const found = { comment, byHolder, liked: false, ...(answered ? { replyToAuthor: answered.author } : {}) };
    return view(found, creator);
  }

  isModerator(account: Address): boolean {
    return this.moderators.includes(account);
  }

  async remove(id: number, account: Address): Promise<Remover> {
    const comment = await this.readable(id);
    const { creator } = await this.campaign(comment.campaign);
    const remover = removerOf(comment, account, creator, this.moderators);
    if (!remover) {
      throw new DomainError("not_allowed", "only its author and the campaign's creator can remove a comment");
    }
    await this.comments.remove(id, account, remover);
    this.log.info({ campaign: comment.campaign, comment: id, by: account, as: remover }, "comment removed");
    return remover;
  }

  async like(id: number, account: Address, isLiked: boolean): Promise<number> {
    await this.readable(id);
    return this.comments.like(id, account, isLiked);
  }

  /** Comments wait for the index: before that, a re-org could hand their campaign's address to another one. */
  private async campaign(address: Address): Promise<CampaignState> {
    const campaign = await this.campaigns.getCampaign(address);
    if (!campaign) throw new DomainError("unknown_campaign", `campaign ${address} is not indexed`);
    return campaign;
  }

  private filter({ address, creator }: CampaignState, reader: Reader): CommentFilter {
    return { campaign: address, creator, ...reader };
  }

  private async readable(id: number): Promise<Comment> {
    const comment = await this.comments.get(id);
    if (!comment || comment.removedAs) throw gone();
    return comment;
  }

  private async isHolder(campaign: Address, account: Address): Promise<boolean> {
    const [position, shares] = await Promise.all([
      this.campaigns.getPosition(campaign, account),
      this.campaigns.listSharesForAccount(campaign, account),
    ]);
    return (position?.poolBalance ?? 0n) > 0n || shares.some((s) => s.shares > 0n);
  }
}

async function checkPace(comments: CommentStore, campaign: Address, author: Address, isMember: boolean): Promise<void> {
  const since = (ms: number) => new Date(Date.now() - ms);
  const minute = await comments.countBy(author, since(MINUTE_MS));
  const day = await comments.countBy(author, since(24 * HOUR_MS));
  if (minute >= PER_MINUTE || day >= PER_DAY) {
    throw new DomainError("too_many_comments", `at most ${PER_MINUTE} comments a minute and ${PER_DAY} a day`);
  }
  if (!isMember && (await comments.countIn(campaign, since(HOUR_MS))) >= PER_CAMPAIGN_HOUR) {
    throw new DomainError("too_many_comments", "this campaign gets too many comments now: only holders can write");
  }
}

const gone = () => new DomainError("unknown_comment", "there is no such comment, or it was removed");

const view = (found: FoundComment, creator: Address): CommentView => ({
  ...found,
  byCreator: found.comment.author === creator,
});

/** Where a page ended. The likes are needed for the order by likes. */
const cursorOf = ({ likes, id }: Comment): string => `${likes}.${id}`;

function readCursor(cursor: string): Pick<Comment, "id" | "likes"> {
  const [likes = "", id = ""] = cursor.split(".");
  return { likes: Number(likes), id: Number(id) };
}
