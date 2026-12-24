"use client";

import { useState } from "react";
import { ChevronDown, ChevronUp, Spinner } from "@/shared/ui/icons";
import { fmtNum } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { api, type CommentDto, type ThreadDto } from "@/lib/api/client";
import { useRefreshComments, useReplies, type CommentsView } from "@/lib/hooks/comments";
import { CommentItem } from "./comment-item";
import { Composer } from "./composer";
import { nameOf, type AnyComment, type CommentedCampaign } from "./people";
import { useSignedIn } from "./use-signed-in";

interface CommentThreadProps {
  thread: ThreadDto;
  campaign: CommentedCampaign;
  view: CommentsView;
  now: number;
  /** The viewer is about to write in it. */
  onAnswer: () => void;
  onRemoved: () => void;
}

/** A comment, and what was answered to it. */
export function CommentThread({ thread, campaign, view, now, onAnswer, onRemoved }: CommentThreadProps) {
  const { address: viewer } = useWallet();
  const signedIn = useSignedIn();
  const refresh = useRefreshComments(campaign.address);
  const [isOpen, setIsOpen] = useState(true);
  const [wantsAll, setWantsAll] = useState(false);
  /** What the viewer is about to answer. */
  const [answered, setAnswered] = useState<CommentDto>();
  /** What the viewer has answered, with how many replies there were before. It is the last of all: often not here yet. */
  const [posted, setPosted] = useState<{ comment: CommentDto; before: number }[]>([]);

  const rest = useReplies(campaign.address, thread.id, view, viewer, wantsAll && isOpen);
  const loaded = rest.replies ?? thread.replies;
  const own = posted.filter(({ comment }) => !loaded.some(({ id }) => id === comment.id));
  // The server counts them too, but the page may not have heard from it since.
  const uncounted = own.filter(({ before }) => before === thread.replyCount).length;
  const hasAll = rest.replies !== undefined && !rest.hasMore;
  const left = hasAll ? 0 : Math.max(0, thread.replyCount + uncounted - loaded.length - own.length);
  const count = loaded.length + own.length + left;

  async function reply(text: string) {
    const to = answered!;
    const comment = await signedIn((token) => api.postComment(token, campaign.address, text, to.id));
    if (!comment) return false;
    setPosted((posted) =>
      // The same words sent twice are one comment.
      posted.some((reply) => reply.comment.id === comment.id) ? posted : [...posted, { comment, before: thread.replyCount }]
    );
    setAnswered((now) => (now?.id === to.id ? undefined : now));
    setIsOpen(true);
    void refresh();
    return true;
  }

  const about = (comment: AnyComment) => ({
    comment,
    campaign,
    now,
    onReply: () => {
      setAnswered((before) => (comment.removedBy || before?.id === comment.id ? undefined : comment));
      onAnswer();
    },
  });

  const composer = (comment: AnyComment) =>
    answered?.id === comment.id && (
      <Composer
        className="mb-1 mt-3"
        draft={`reply:${comment.id}`}
        placeholder={`Reply to ${nameOf(answered.author, campaign)}`}
        action="Reply"
        onSend={reply}
        onCancel={() => setAnswered(undefined)}
      />
    );

  const item = (comment: AnyComment) => (
    <li key={comment.id}>
      <CommentItem
        {...about(comment)}
        isReply
        onRemoved={async () => {
          setPosted((posted) => posted.filter((reply) => reply.comment.id !== comment.id));
          await refresh();
        }}
      >
        {composer(comment)}
      </CommentItem>
    </li>
  );

  const Chevron = isOpen ? ChevronUp : ChevronDown;
  return (
    <CommentItem
      {...about(thread)}
      isAnswered={count > 0}
      onRemoved={async () => {
        await refresh();
        onRemoved();
      }}
    >
      {composer(thread)}
      {count > 0 && (
        <button
          type="button"
          aria-expanded={isOpen}
          onClick={() => setIsOpen(!isOpen)}
          className="mt-0.5 flex h-5 items-center gap-1.5 text-xs text-ink transition-colors duration-150 hover:text-ink-subtle"
        >
          {fmtNum(count)} {count === 1 ? "reply" : "replies"}
          <Chevron />
        </button>
      )}
      {isOpen && count > 0 && (
        <ul className="mt-3 space-y-[22px]">
          {loaded.map(item)}
          {left > 0 && (
            <li className="flex items-center gap-2 text-xs text-ink-subtle">
              <button
                type="button"
                onClick={() => (rest.replies ? rest.loadMore() : wantsAll ? rest.refetch() : setWantsAll(true))}
                className="-my-2 py-2 transition-colors duration-150 hover:text-ink"
              >
                {rest.isError || rest.isMoreFailed
                  ? "The other replies did not load. Try again"
                  : `Show ${fmtNum(left)} more ${left === 1 ? "reply" : "replies"}`}
              </button>
              {(rest.isLoading || rest.isLoadingMore) && <Spinner className="h-3 w-3" />}
            </li>
          )}
          {own.map(({ comment }) => item(comment))}
        </ul>
      )}
    </CommentItem>
  );
}
