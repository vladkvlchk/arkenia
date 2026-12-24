"use client";

import { useState } from "react";
import Link from "next/link";
import { cn } from "@/shared/lib/cn";
import { fmtAgo, fmtDateTimeYear } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { CampaignMonogram } from "@/entities/campaign";
import { CommentMenu } from "./comment-menu";
import { LikeButton } from "./like-button";
import { isSame, nameOf, type AnyComment, type CommentedCampaign, type Remover } from "./people";

interface CommentItemProps {
  comment: AnyComment;
  campaign: CommentedCampaign;
  now: number;
  isReply?: boolean;
  isAnswered?: boolean;
  onReply: () => void;
  onRemoved: () => Promise<unknown>;
  /** Under it, in the column of its text. */
  children?: React.ReactNode;
}

const REMOVED: Record<Remover, string> = {
  author: "Deleted by its author",
  creator: "Removed by the creator",
  moderator: "Removed by a moderator",
};

/** More lines than this are somebody taking the page for themselves. */
const MAX_LINES = 12;

export function CommentItem({ comment, campaign, now, isReply = false, children, ...rest }: CommentItemProps) {
  const picture = cn("shrink-0 rounded-full", isReply ? "h-7 w-7" : "h-9 w-9");
  return (
    <article className={cn("flex", isReply ? "gap-2.5" : "gap-3.5")}>
      {!comment.removedBy && comment.byCreator ? (
        <CampaignMonogram name={campaign.name} coverUrl={campaign.coverUrl} className={picture} />
      ) : (
        <span aria-hidden className={cn("border border-line-strong", picture)} />
      )}
      <div className="min-w-0 flex-1">
        {comment.removedBy ? (
          <p className={cn("flex items-center text-sm text-ink-subtle", isReply ? "min-h-7" : "min-h-9")}>
            {REMOVED[comment.removedBy]}
          </p>
        ) : (
          <Words comment={comment} campaign={campaign} now={now} {...rest} />
        )}
        {children}
      </div>
    </article>
  );
}

type WordsProps = Omit<CommentItemProps, "comment" | "children" | "isReply"> & {
  comment: Exclude<AnyComment, { removedBy: Remover }>;
};

function Words({ comment, campaign, now, isAnswered = false, onReply, onRemoved }: WordsProps) {
  const { address } = useWallet();
  const { author, body, createdAt, replyTo } = comment;
  const name = nameOf(author, campaign);
  const [isLong, setIsLong] = useState(() => body.split("\n").length > MAX_LINES);

  return (
    <>
      <div className="flex h-5 items-center text-xs text-ink-subtle">
        <Link
          href={`/profile/${author}`}
          title={author}
          className="truncate text-meta font-medium text-ink transition-colors duration-150 hover:text-ink-subtle"
        >
          {name}
        </Link>
        {comment.byCreator ? (
          <span className="ml-2.5 flex h-5 shrink-0 items-center rounded-full bg-accent px-[7px] text-accent-on">Creator</span>
        ) : (
          <>
            {isSame(author, address) && <span className="ml-3 shrink-0">You</span>}
            {comment.byHolder && <span className="ml-3 mr-1.5 shrink-0">Holder</span>}
          </>
        )}
        <time dateTime={createdAt} title={fmtDateTimeYear(createdAt)} className="ml-2.5 mr-4 shrink-0 text-ink-faint">
          {fmtAgo(createdAt, now)}
        </time>
        <CommentMenu comment={comment} campaign={campaign} isAnswered={isAnswered} onRemoved={onRemoved} />
      </div>
      <p
        dir="auto"
        className={cn(
          // Some characters can be stacked as high as the page: what leaves its lines is cut off.
          "mt-[5px] overflow-hidden whitespace-pre-line text-sm leading-[22px] tracking-[-0.01em] text-ink [overflow-wrap:anywhere]",
          isLong && "line-clamp-[12]"
        )}
      >
        {/* Apart from the words, which may run from right to left. */}
        {replyTo && <bdi className="font-medium">@{nameOf(replyTo.author, campaign)} </bdi>}
        {body}
      </p>
      {isLong && (
        <button type="button" onClick={() => setIsLong(false)} className="text-xs text-ink-subtle hover:text-ink">
          Show all of it
        </button>
      )}
      <div className="mt-[5px] flex h-5 items-center gap-4 text-xs text-ink-subtle">
        <LikeButton comment={comment} />
        <button
          type="button"
          onClick={onReply}
          aria-label={`Reply to ${name}`}
          className="-my-2 py-2 transition-colors duration-150 hover:text-ink"
        >
          Reply
        </button>
      </div>
    </>
  );
}
