import { useState } from "react";
import type { InfiniteQueryObserverResult, QueryObserverResult } from "@tanstack/react-query";

/**
 * What a page needs to know of a question that is asked again every few seconds.
 *
 * To react-query every attempt is "loading" until there has been an answer. A page that goes by that takes everything
 * away every ten seconds while the server is down, with the form that somebody is filling in, and puts it back a
 * second later. Here only the first attempt is loading. After it there is an answer, or an error until there is one.
 */
export function toAnswer<T>({ data, error, isLoading, isError, isFetched, refetch }: QueryObserverResult<T, Error>) {
  return {
    data,
    error,
    isLoading: isLoading && !isFetched,
    isError: isError || (isFetched && data === undefined),
    refetch,
  };
}

/**
 * The same, and `error` is what went wrong with the last attempt that ended. react-query forgets that as soon as it
 * asks again, so what a page leaves out because of one error would be back for a second with every attempt.
 */
export function useAnswer<T>(query: QueryObserverResult<T, Error>) {
  const isAskingAgain = query.isFetched && query.data === undefined && !query.error;
  const [last, setLast] = useState(query.error);
  if (!isAskingAgain && last !== query.error) setLast(query.error);
  return { ...toAnswer(query), error: isAskingAgain ? last : query.error };
}

/** Of a list that comes page by page: whether there is more of it, and how to get that. */
export function toPages<T>(query: InfiniteQueryObserverResult<T, Error>) {
  return {
    hasMore: query.hasNextPage,
    isLoadingMore: query.isFetchingNextPage,
    isMoreFailed: query.isFetchNextPageError,
    loadMore: () => void query.fetchNextPage(),
  };
}
