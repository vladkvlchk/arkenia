"use client";

/** What people say about a campaign, as the server gives it: page by page. */
import { useCallback, useMemo } from "react";
import { useInfiniteQuery, useQueryClient } from "@tanstack/react-query";
import { API_ENABLED } from "@/shared/config";
import { api, type CommentSort } from "../api/client";
import { toAnswer } from "./answer";

type Addr = `0x${string}`;

export interface CommentsView {
  sort: CommentSort;
  /** Only what the holders say, and the creator, who answers them. */
  holdersOnly: boolean;
}

const ALL = ["v3", "comments"];
const keyOf = (campaign: Addr) => [...ALL, campaign.toLowerCase()];

const PAGES = {
  initialPageParam: undefined as string | undefined,
  getNextPageParam: (page: { next?: string }) => page.next,
  staleTime: 10_000,
  // Every page of them is read again. Nobody waits for a comment the way they wait for money.
  refetchInterval: 30_000,
  retry: 1,
};

/** The comments of a campaign with their first replies. `viewer` is whose likes to point out. */
export function useComments(campaign: Addr, view: CommentsView, viewer?: Addr) {
  const about = keyOf(campaign);
  const query = useInfiniteQuery({
    ...PAGES,
    queryKey: [...about, "threads", view, viewer?.toLowerCase()],
    queryFn: ({ pageParam }) => api.comments(campaign, { ...view, account: viewer, cursor: pageParam }),
    enabled: API_ENABLED,
    // In another order, or for another wallet, they are still the comments of this campaign.
    placeholderData: (data, before) => (before?.queryKey[2] === about[2] ? data : undefined),
  });
  const { data } = query;
  return {
    ...toAnswer(query),
    threads: useMemo(() => data && once(data.pages.flatMap((page) => page.comments)), [data]),
    /** Replies too, and whatever the view leaves out. */
    total: data?.pages.at(-1)?.total,
    ...more(query),
  };
}

/** All the replies of one thread, once somebody wants them. */
export function useReplies(campaign: Addr, thread: string, view: CommentsView, viewer?: Addr, enabled = true) {
  const { holdersOnly } = view;
  const query = useInfiniteQuery({
    ...PAGES,
    queryKey: [...keyOf(campaign), "replies", thread, holdersOnly, viewer?.toLowerCase()],
    queryFn: ({ pageParam }) => api.replies(thread, { holdersOnly, account: viewer, after: pageParam }),
    enabled: API_ENABLED && enabled,
  });
  const { data } = query;
  return {
    ...toAnswer(query),
    replies: useMemo(() => data && once(data.pages.flatMap((page) => page.replies)), [data]),
    ...more(query),
  };
}

/** Reads the comments of a campaign again, after a change to them. Ends when they are here. */
export function useRefreshComments(campaign: Addr) {
  const queryClient = useQueryClient();
  return useCallback(() => queryClient.invalidateQueries({ queryKey: keyOf(campaign) }), [queryClient, campaign]);
}

/**
 * After a change that the page shows by itself, such as a like. The comments are read again when they are next needed,
 * and not now: that could put them in another order right under the cursor.
 */
export function useOutdateComments() {
  const queryClient = useQueryClient();
  return useCallback(() => void queryClient.invalidateQueries({ queryKey: ALL, refetchType: "none" }), [queryClient]);
}

const more = (query: Pick<ReturnType<typeof useInfiniteQuery>, "hasNextPage" | "isFetchingNextPage" | "isFetchNextPageError"> & { fetchNextPage: () => Promise<unknown> }) => ({
  hasMore: query.hasNextPage,
  isLoadingMore: query.isFetchingNextPage,
  isMoreFailed: query.isFetchNextPageError,
  loadMore: () => query.fetchNextPage(),
});

/** Likes move comments between pages while they are read, so that one may come twice. */
function once<T extends { id: string }>(items: T[]): T[] {
  return [...new Map(items.map((item) => [item.id, item])).values()];
}
