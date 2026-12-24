"use client";

import { useState } from "react";
import {
  Button,
  Checkbox,
  EmptyState,
  NotLoaded,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/ui";
import { ChevronDown } from "@/shared/ui/icons";
import { useNow } from "@/shared/lib/use-now";
import { useWallet } from "@/shared/lib/mock-wallet";
import { api, type CommentSort, type ThreadDto } from "@/lib/api/client";
import { useRefreshComments, type CommentsView, type useComments } from "@/lib/hooks/comments";
import { CommentThread } from "./comment-thread";
import { Composer } from "./composer";
import { isSame, type CommentedCampaign } from "./people";
import { useSignedIn } from "./use-signed-in";

const SORTS: Record<CommentSort, string> = { newest: "Newest", oldest: "Oldest", top: "Most liked" };

interface CommentsProps {
  campaign: CommentedCampaign;
  comments: ReturnType<typeof useComments>;
  view: CommentsView;
  onViewChange: (view: CommentsView) => void;
}

/** What people say about a campaign, and the field to say something in. */
export function Comments({ campaign, comments, view, onViewChange }: CommentsProps) {
  const now = useNow(30_000);
  const signedIn = useSignedIn();
  const refresh = useRefreshComments(campaign.address);
  /** What the viewer has written. It stays under the field, in whatever order the others are, until that changes. */
  const [posted, setPosted] = useState<ThreadDto[]>([]);
  /** Where the viewer has begun to answer. New comments push old ones off the last page, but not from under their hands. */
  const [answered, setAnswered] = useState<ThreadDto[]>([]);

  const { threads = [], total } = comments;
  const own = posted.map((comment) => threads.find(({ id }) => id === comment.id) ?? comment);
  const others = [...threads, ...without(answered, threads)];

  function change(part: Partial<CommentsView>) {
    setPosted([]);
    setAnswered([]);
    onViewChange({ ...view, ...part });
  }

  async function post(text: string) {
    const comment = await signedIn((token) => api.postComment(token, campaign.address, text));
    if (!comment) return false;
    setPosted((posted) => [{ ...comment, replies: [], replyCount: 0 }, ...without(posted, [comment])]);
    void refresh();
    return true;
  }

  return (
    <div>
      <Composer draft={campaign.address} placeholder="Add a comment…" action="Post" onSend={post} />

      {(!!total || view.holdersOnly) && (
        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
          <Select value={view.sort} onValueChange={(sort) => change({ sort: sort as CommentSort })}>
            <SelectTrigger aria-label="Order of comments">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {Object.entries(SORTS).map(([sort, name]) => (
                <SelectItem key={sort} value={sort}>
                  {name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Checkbox
            checked={view.holdersOnly}
            onChange={(e) => change({ holdersOnly: e.target.checked })}
            className="gap-2 [&_input:not(:checked)]:border-line-strong"
          >
            Holders only
          </Checkbox>
        </div>
      )}

      <div className="mt-7">
        {comments.threads === undefined && own.length === 0 ? (
          <NotLoaded isLoading={!comments.isError} onRetry={comments.refetch} className="h-[280px]" />
        ) : own.length + others.length === 0 ? (
          <Nobody campaign={campaign} isFiltered={view.holdersOnly} onClear={() => change({ holdersOnly: false })} />
        ) : (
          <ul className="space-y-[22px]">
            {[...own, ...without(others, own)].map((thread) => (
              <li key={thread.id}>
                <CommentThread
                  thread={thread}
                  campaign={campaign}
                  view={view}
                  now={now}
                  onAnswer={() => setAnswered((answered) => [...without(answered, [thread]), thread])}
                  onRemoved={() => {
                    setPosted((posted) => without(posted, [thread]));
                    setAnswered((answered) => without(answered, [thread]));
                  }}
                />
              </li>
            ))}
          </ul>
        )}
        {comments.hasMore && (
          <div className="mt-7 text-center">
            <Button variant="secondary" onClick={comments.loadMore} loading={comments.isLoadingMore}>
              Show more
              <ChevronDown />
            </Button>
            {comments.isMoreFailed && (
              <p role="alert" className="mt-2 text-xs text-danger">
                Our server did not answer. Try again in a minute.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

const without = <T extends { id: string }>(threads: T[], these: { id: string }[]): T[] =>
  threads.filter(({ id }) => !these.some((other) => other.id === id));

function Nobody({ campaign, isFiltered, onClear }: { campaign: CommentedCampaign; isFiltered: boolean; onClear: () => void }) {
  const { address } = useWallet();
  if (isFiltered) {
    return (
      <EmptyState
        title="No comments from holders"
        description="Holders are those who have money in this campaign now."
        action={
          <Button variant="outline" onClick={onClear}>
            Show all comments
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      title="No comments yet"
      description={
        isSame(campaign.creator.address, address)
          ? "Questions about your campaign will be here. What you write is marked as the creator’s."
          : "Ask the creator a question, or say what you think of this campaign."
      }
    />
  );
}
