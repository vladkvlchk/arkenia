import { act, renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, type CommentsDto, type ThreadDto } from "../api/client";
import { useComments, useRefreshComments, useReplies, type CommentsView } from "./comments";

vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  API_ENABLED: true,
}));

const CAMPAIGN = `0x${"Ab".repeat(20)}` as const;
const OTHER = `0x${"cd".repeat(20)}` as const;
const ME = `0x${"11".repeat(20)}` as const;
const NEWEST: CommentsView = { sort: "newest", holdersOnly: false };

const thread = (id: string, change: Partial<ThreadDto> = {}) =>
  ({ id, body: `words ${id}`, replies: [], replyCount: 0, likes: 0, ...change }) as ThreadDto;
const page = (ids: string[], total: number, next?: string): CommentsDto => ({ comments: ids.map((id) => thread(id)), total, next });

const comments = vi.spyOn(api, "comments");
const replies = vi.spyOn(api, "replies");

let client: QueryClient;
const wrapper = ({ children }: { children: React.ReactNode }) => (
  <QueryClientProvider client={client}>{children}</QueryClientProvider>
);

beforeEach(() => {
  client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  comments.mockReset().mockImplementation(async (_, { cursor }) =>
    cursor === "after 2" ? page(["2", "1"], 4) : page(["3", "2"], 3, "after 2")
  );
  replies.mockReset().mockImplementation(async (_, { after }) =>
    after ? { replies: [thread("13")] } : { replies: [thread("11"), thread("12")], next: "12" }
  );
});

const read = (start: { campaign?: `0x${string}`; view?: CommentsView; viewer?: `0x${string}` } = {}) =>
  renderHook(({ campaign = CAMPAIGN, view = NEWEST, viewer }: typeof start) => useComments(campaign, view, viewer), {
    wrapper,
    initialProps: start,
  });
const ids = (hook: { result: { current: ReturnType<typeof useComments> } }) => hook.result.current.threads?.map(({ id }) => id);

describe("useComments", () => {
  it("reads the first page, and the next one when asked", async () => {
    const hook = read({ viewer: ME });
    await waitFor(() => expect(ids(hook)).toEqual(["3", "2"]));
    expect(comments).toHaveBeenLastCalledWith(CAMPAIGN, { ...NEWEST, account: ME, cursor: undefined });
    expect(hook.result.current).toMatchObject({ total: 3, hasMore: true });

    act(() => void hook.result.current.loadMore());
    // One of them has moved to the second page in the meantime. It is there once.
    await waitFor(() => expect(ids(hook)).toEqual(["3", "2", "1"]));
    expect(comments).toHaveBeenLastCalledWith(CAMPAIGN, { ...NEWEST, account: ME, cursor: "after 2" });
    expect(hook.result.current).toMatchObject({ total: 4, hasMore: false });
  });

  it("keeps what it has when the next page does not come", async () => {
    const hook = read();
    await waitFor(() => expect(ids(hook)).toBeDefined());
    comments.mockRejectedValue(new ApiError("network_error", "", 0));
    act(() => void hook.result.current.loadMore());
    await waitFor(() => expect(hook.result.current.isMoreFailed).toBe(true));
    expect(ids(hook)).toEqual(["3", "2"]);
  });

  it("keeps the comments on the page while they are put in another order", async () => {
    const hook = read();
    await waitFor(() => expect(ids(hook)).toEqual(["3", "2"]));
    let answer!: (page: CommentsDto) => void;
    comments.mockReturnValue(new Promise((resolve) => (answer = resolve)));

    hook.rerender({ view: { sort: "top", holdersOnly: false } });
    expect(ids(hook)).toEqual(["3", "2"]);
    act(() => answer(page(["1", "2"], 3)));
    await waitFor(() => expect(ids(hook)).toEqual(["1", "2"]));
  });

  it("never shows the comments of one campaign under another", async () => {
    const hook = read();
    await waitFor(() => expect(ids(hook)).toEqual(["3", "2"]));
    comments.mockReturnValue(new Promise(() => {}));
    hook.rerender({ campaign: OTHER });
    expect(ids(hook)).toBeUndefined();
  });

  it("says why there are none", async () => {
    comments.mockRejectedValue(new ApiError("http_404", "", 404));
    const hook = read();
    await waitFor(() => expect(hook.result.current.isError).toBe(true));
    expect(hook.result.current.error).toMatchObject({ code: "http_404" });
    expect(ids(hook)).toBeUndefined();
  });
});

describe("useReplies", () => {
  const view = { ...NEWEST, holdersOnly: true };

  it("reads nothing until somebody wants them", async () => {
    const hook = renderHook(({ enabled }) => useReplies(CAMPAIGN, "1", view, ME, enabled), {
      wrapper,
      initialProps: { enabled: false },
    });
    expect(replies).not.toHaveBeenCalled();

    hook.rerender({ enabled: true });
    await waitFor(() => expect(hook.result.current.replies).toHaveLength(2));
    expect(replies).toHaveBeenLastCalledWith("1", { holdersOnly: true, account: ME, after: undefined });

    act(() => void hook.result.current.loadMore());
    await waitFor(() => expect(hook.result.current.replies?.map(({ id }) => id)).toEqual(["11", "12", "13"]));
    expect(replies).toHaveBeenLastCalledWith("1", { holdersOnly: true, account: ME, after: "12" });
    expect(hook.result.current.hasMore).toBe(false);
  });
});

describe("useRefreshComments", () => {
  it("reads the comments and the replies of this campaign again", async () => {
    const hook = renderHook(
      () => ({
        threads: useComments(CAMPAIGN, NEWEST).threads,
        replies: useReplies(CAMPAIGN, "1", NEWEST).replies,
        others: useComments(OTHER, NEWEST).threads,
        refresh: useRefreshComments(CAMPAIGN),
      }),
      { wrapper }
    );
    await waitFor(() => expect(hook.result.current.threads && hook.result.current.replies && hook.result.current.others).toBeDefined());
    comments.mockClear().mockResolvedValue(page(["4"], 5));
    replies.mockClear();

    await act(() => hook.result.current.refresh());
    expect(comments.mock.calls.map(([campaign]) => campaign)).toEqual([CAMPAIGN]);
    expect(replies).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(hook.result.current.threads?.map(({ id }) => id)).toEqual(["4"]));
  });
});
