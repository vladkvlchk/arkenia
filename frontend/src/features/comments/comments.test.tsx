import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UserRejectedRequestError } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { ApiError, api, type CommentDto, type RemovedCommentDto } from "@/lib/api/client";
import { useComments, type CommentsView } from "@/lib/hooks/comments";
import { NotSignedIn } from "@/lib/session/session";
import { Comments } from "./comments";

/**
 * The comments with everything that belongs to them, against a server made for this. What is easy to get wrong here is
 * between the parts: words that are lost, a comment that comes twice, or one that the page says is gone and is not.
 */
const { act: signedInAs, isModerator, connect } = vi.hoisted(() => ({ act: vi.fn(), isModerator: vi.fn(), connect: vi.fn() }));
let me: `0x${string}` | undefined;

vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  API_ENABLED: true,
}));
vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ address: me, status: me ? "connected" : "disconnected", connect }),
}));
vi.mock("@/lib/session", async () => ({
  NotSignedIn: (await vi.importActual<typeof import("@/lib/session/session")>("@/lib/session/session")).NotSignedIn,
  sessions: { act: signedInAs, isModerator },
}));

const account = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as const;
const [ANN, BOB, CREATOR] = [account(0xa1), account(0xb2), account(0xc3)];
const campaign = { address: account(0xca), name: "Aurora Compute", creator: { address: CREATOR } };

// The server
type Stored = CommentDto & { thread?: string; removed?: RemovedCommentDto["removedBy"] };
let stored: Stored[];
let clock: number;

const say = (author: `0x${string}`, body: string, change: Partial<Stored> = {}): Stored => {
  const comment: Stored = {
    id: `${stored.length + 1}`,
    createdAt: new Date((clock += 1000)).toISOString(),
    author,
    byHolder: author === BOB,
    byCreator: author === CREATOR,
    body,
    likes: 0,
    liked: false,
    ...change,
  };
  stored.push(comment);
  return comment;
};
const answer = (to: Stored, author: `0x${string}`, body: string) =>
  say(author, body, { thread: to.thread ?? to.id, replyTo: { id: to.id, author: to.author } });
const given = ({ thread: _, removed, ...comment }: Stored) =>
  removed ? { id: comment.id, createdAt: comment.createdAt, removedBy: removed } : comment;
const repliesTo = (id: string) => stored.filter(({ thread }) => thread === id);

const server = {
  comments: vi.spyOn(api, "comments"),
  replies: vi.spyOn(api, "replies"),
  post: vi.spyOn(api, "postComment"),
  remove: vi.spyOn(api, "removeComment"),
  like: vi.spyOn(api, "likeComment"),
};

beforeEach(() => {
  sessionStorage.clear();
  vi.clearAllMocks();
  me = ANN;
  stored = [];
  clock = Date.now() - 3_600_000;
  isModerator.mockReturnValue(false);
  signedInAs.mockImplementation((_: string, what: (token: string) => unknown) => what("token"));
  server.comments.mockImplementation(async (_, { sort, holdersOnly }) => {
    const threads = stored.filter((c) => !c.thread && (!holdersOnly || c.byHolder || c.byCreator));
    if (sort === "newest") threads.reverse();
    if (sort === "top") threads.sort((a, b) => b.likes - a.likes);
    return {
      comments: threads.map((c) => ({
        ...given(c),
        replies: repliesTo(c.id).slice(0, 3).map(given),
        replyCount: repliesTo(c.id).length,
      })),
      total: stored.filter((c) => !c.removed).length,
    };
  });
  server.replies.mockImplementation(async (id) => ({ replies: repliesTo(id).map(given) }));
  server.post.mockImplementation(async (_token, _address, body, replyTo) => {
    const to = stored.find(({ id }) => id === replyTo);
    return given(to ? answer(to, me!, body) : say(me!, body)) as CommentDto;
  });
  server.remove.mockImplementation(async (_token, id) => {
    const comment = stored.find((c) => c.id === id)!;
    if (comment.author === me && repliesTo(id).length === 0) stored = stored.filter((c) => c !== comment);
    else comment.removed = comment.author === me ? "author" : "creator";
    return { removedBy: "author" };
  });
  server.like.mockImplementation(async (_token, id, liked) => {
    const comment = stored.find((c) => c.id === id)!;
    Object.assign(comment, { liked, likes: comment.likes + (liked ? 1 : -1) });
    return { liked, likes: comment.likes };
  });
});

// The page
function Page() {
  const [view, setView] = useState<CommentsView>({ sort: "newest", holdersOnly: false });
  return <Comments campaign={campaign} comments={useComments(campaign.address, view, me)} view={view} onViewChange={setView} />;
}
async function open(client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } })) {
  const user = userEvent.setup();
  const page = () => (
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Page />
      </ToastProvider>
    </QueryClientProvider>
  );
  const { unmount, rerender } = render(page());
  await waitFor(() => expect(server.comments).toHaveBeenCalled());
  await waitFor(() => expect(screen.queryByText(/^Loading/)).not.toBeInTheDocument());
  return {
    user,
    client,
    unmount,
    rerender: () => rerender(page()),
    /** As it happens every half a minute. */
    readAgain: () => act(() => client.refetchQueries()),
  };
}
const field = (name = "Add a comment…") => screen.getByRole("textbox", { name });
const post = () => screen.getByRole("button", { name: "Post" });
/** The words of a comment, without the ones that answer it. */
const words = (article: HTMLElement) => article.querySelector("p")!.textContent!;
const said = () => screen.queryAllByRole("article").map(words);
const the = (text: string) => screen.getAllByRole("article").find((article) => words(article).endsWith(text))!;
const headOf = (text: string) => the(text).querySelector("time")!.parentElement!.textContent;
const press = (user: ReturnType<typeof userEvent.setup>, text: string, name: RegExp) =>
  user.click(within(the(text)).getAllByRole("button", { name })[0]);
async function choose(user: ReturnType<typeof userEvent.setup>, text: string, item: string) {
  await press(user, text, /^More about/);
  await user.click(await screen.findByRole("button", { name: item }));
}

describe("reading", () => {
  it("shows who said what, and marks holders and the creator", async () => {
    say(ANN, "Mine");
    say(BOB, "I am in");
    say(CREATOR, "Welcome");
    await open();
    await waitFor(() => expect(said()).toEqual(["Welcome", "I am in", "Mine"]));
    expect(headOf("Mine")).toMatch(/^0x0000…00a1You59m ago$/);
    expect(headOf("I am in")).toMatch(/^0x0000…00b2Holder59m ago$/);
    expect(headOf("Welcome")).toMatch(/^Aurora ComputeCreator59m ago$/);
    expect(within(the("I am in")).getByRole("link")).toHaveAttribute("href", `/profile/${BOB}`);
  });

  it("says who took a comment away, and shows nothing else of it", async () => {
    say(BOB, "Secret", { removed: "creator" });
    const deleted = say(BOB, "Never mind", { removed: "author" });
    answer(deleted, ANN, "Why?");
    say(BOB, "Bad", { removed: "moderator" });
    await open();
    await waitFor(() =>
      expect(said()).toEqual(["Removed by a moderator", "Deleted by its author", "@0x0000…00b2 Why?", "Removed by the creator"])
    );
    const [removed] = screen.getAllByRole("article");
    expect(within(removed).queryByRole("button")).not.toBeInTheDocument();
    expect(within(removed).queryByRole("link")).not.toBeInTheDocument();
  });

  it("shows a wall of lines only to whoever asks", async () => {
    say(BOB, Array.from({ length: 13 }, (_, i) => `${i}`).join("\n"));
    say(BOB, "one\ntwo");
    const { user } = await open();
    const [more] = await screen.findAllByRole("button", { name: "Show all of it" });
    expect(screen.getAllByRole("button", { name: "Show all of it" })).toHaveLength(1);
    await user.click(more);
    expect(screen.queryByRole("button", { name: "Show all of it" })).not.toBeInTheDocument();
  });

  it("can be put in another order, or be that of the holders", async () => {
    say(ANN, "First", { likes: 2 });
    say(BOB, "Second", { likes: 5 });
    const { user } = await open();
    await waitFor(() => expect(said()).toEqual(["Second", "First"]));
    await user.click(screen.getByRole("combobox", { name: "Order of comments" }));
    await user.click(await screen.findByRole("option", { name: "Oldest" }));
    await waitFor(() => expect(said()).toEqual(["First", "Second"]));
    await user.click(screen.getByRole("checkbox", { name: "Holders only" }));
    await waitFor(() => expect(said()).toEqual(["Second"]));
  });

  it("leads back from holders who have said nothing", async () => {
    say(ANN, "Hello");
    const { user } = await open();
    await user.click(await screen.findByRole("checkbox", { name: "Holders only" }));
    expect(await screen.findByText("No comments from holders")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Show all comments" }));
    await waitFor(() => expect(said()).toEqual(["Hello"]));
  });

  it.each([
    ["a visitor", undefined, /^Ask the creator a question/],
    ["the creator", CREATOR, /^Questions about your campaign/],
  ])("speaks to %s when there is nothing yet", async (_, account, text) => {
    me = account;
    await open();
    expect(await screen.findByText("No comments yet")).toBeInTheDocument();
    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  it("says that the server is away, and lets them write all the same", async () => {
    server.comments.mockRejectedValue(new ApiError("network_error", "", 0));
    const { user } = await open();
    const again = await screen.findByRole("button", { name: "Retry" });
    expect(field()).toBeInTheDocument();
    say(BOB, "Back");
    server.comments.mockResolvedValue({ comments: [{ ...stored[0], replies: [], replyCount: 0 }], total: 1 });
    await user.click(again);
    await waitFor(() => expect(said()).toEqual(["Back"]));
  });
});

describe("writing", () => {
  it("puts a comment under the field at once, whatever the order", async () => {
    say(BOB, "Popular", { likes: 9 });
    const { user } = await open();
    await user.click(await screen.findByRole("combobox", { name: "Order of comments" }));
    await user.click(await screen.findByRole("option", { name: "Most liked" }));
    await user.type(field(), "Hello");
    await user.click(post());

    await waitFor(() => expect(said()).toEqual(["Hello", "Popular"]));
    expect(server.post).toHaveBeenCalledWith("token", campaign.address, "Hello");
    expect(field()).toHaveValue("");
    // Until the order is chosen again: then it goes where it belongs.
    await user.click(screen.getByRole("combobox", { name: "Order of comments" }));
    await user.click(await screen.findByRole("option", { name: "Oldest" }));
    await waitFor(() => expect(said()).toEqual(["Popular", "Hello"]));
  });

  it("shows it even when the list does not come after that", async () => {
    const { user } = await open();
    await user.type(field(), "Hello");
    server.comments.mockRejectedValue(new ApiError("network_error", "", 0));
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Hello"]));
  });

  it("shows it even when there was no list before that", async () => {
    server.comments.mockRejectedValue(new ApiError("network_error", "", 0));
    const { user } = await open();
    await screen.findByRole("button", { name: "Retry" });
    await user.type(field(), "Hello");
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Hello"]));
  });

  it("shows what others make of it", async () => {
    const { user, readAgain } = await open();
    await user.type(field(), "Hello");
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Hello"]));

    answer(stored[0], BOB, "Hi");
    stored[0].likes = 4;
    await readAgain();
    await waitFor(() => expect(said()).toEqual(["Hello", "@0x0000…00a1 Hi"]));
    expect(within(the("Hello")).getAllByRole("button", { name: /^Like/ })[0]).toHaveAccessibleName("Like (4 likes)");
  });

  // The server gives the same comment for the same words, when they are sent twice.
  it("shows the same comment once", async () => {
    const { user } = await open();
    await user.type(field(), "Hello");
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Hello"]));
    server.post.mockImplementation(async () => given(stored[0]) as CommentDto);
    await user.type(field(), "Hello");
    await user.click(post());
    await waitFor(() => expect(field()).toHaveValue(""));
    expect(said()).toEqual(["Hello"]);
  });

  it("sends with the keyboard, and only once", async () => {
    let done!: (comment: CommentDto) => void;
    server.post.mockReturnValue(new Promise((resolve) => (done = resolve)));
    const { user } = await open();
    await user.type(field(), "Hello{Control>}{Enter}{Enter}{/Control}");
    await user.type(field(), "!");
    expect(server.post).toHaveBeenCalledTimes(1);
    expect(field()).toHaveValue("Hello");
    await act(async () => done(given(say(ANN, "Hello")) as CommentDto));
    await waitFor(() => expect(field()).toHaveValue(""));
  });

  it("does not take nothing, nor more than the server does", async () => {
    const { user } = await open();
    expect(post()).toBeDisabled();
    await user.type(field(), "   ");
    expect(post()).toBeDisabled();
    await user.click(field());
    await user.paste("a".repeat(399 - 3));
    expect(screen.queryByText(/of 500/)).not.toBeInTheDocument();
    await user.paste("a".repeat(4));
    expect(screen.getByText("400 of 500")).toBeInTheDocument();
    await user.paste("a".repeat(100));
    expect(post()).toBeEnabled();
    await user.paste("a");
    expect(screen.getByText("501 of 500")).toBeInTheDocument();
    expect(post()).toBeDisabled();
    await user.keyboard("{Control>}{Enter}{/Control}");
    expect(server.post).not.toHaveBeenCalled();
  });

  it("keeps the words when the field goes away", async () => {
    const { user, unmount } = await open();
    await user.type(field(), "Not yet");
    unmount();
    await open();
    expect(field()).toHaveValue("Not yet");
  });

  it("forgets them once they are sent", async () => {
    const { user, unmount } = await open();
    await user.type(field(), "Hello");
    await user.click(post());
    await waitFor(() => expect(field()).toHaveValue(""));
    unmount();
    await open();
    expect(field()).toHaveValue("");
  });

  it("asks for a wallet, and keeps the words", async () => {
    me = undefined;
    const { user } = await open();
    expect(post()).toBeDisabled();
    await user.type(field(), "Hello");
    await user.click(screen.getByRole("button", { name: "Connect wallet" }));
    expect(connect).toHaveBeenCalled();
    expect(field()).toHaveValue("Hello");
    expect(server.post).not.toHaveBeenCalled();
  });

  it("keeps the words when the wallet does not sign in, and says it once", async () => {
    signedInAs.mockImplementation(async (_account, _what, onAsk) => {
      const refused = Promise.reject(new NotSignedIn(new UserRejectedRequestError(new Error("no"))));
      onAsk(refused);
      return refused;
    });
    const { user } = await open();
    await user.type(field(), "Hello");
    await user.click(post());
    expect(await screen.findByText("Sign-in cancelled")).toBeInTheDocument();
    expect(field()).toHaveValue("Hello");
    expect(post()).toBeEnabled();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("says under the field why the server did not take it", async () => {
    server.post.mockRejectedValueOnce(new ApiError("too_many_comments", "at most 5 comments a minute and 50 a day", 429));
    const { user } = await open();
    await user.type(field(), "Hello");
    await user.click(post());
    expect(await screen.findByRole("alert")).toHaveTextContent("At most 5 comments a minute and 50 a day.");
    expect(field()).toHaveValue("Hello");
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Hello"]));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("puts an emoji where the cursor is", async () => {
    const { user } = await open();
    await user.type(field(), "Tothe moon");
    (field() as HTMLTextAreaElement).setSelectionRange(2, 2);
    await user.click(screen.getByRole("button", { name: "Add an emoji" }));
    await user.click(await screen.findByRole("button", { name: "Rocket" }));
    expect(field()).toHaveValue("To🚀the moon");
    await waitFor(() => expect(field()).toHaveFocus());
    await user.keyboard("!");
    expect(field()).toHaveValue("To🚀!the moon");
  });
});

describe("replies", () => {
  /** With five replies, of which three come with the comment. */
  function long() {
    const question = say(BOB, "When?");
    ["one", "two", "three", "four", "five"].forEach((text) => answer(question, CREATOR, text));
    return question;
  }

  it("answer the comment under which the field was opened", async () => {
    const first = say(BOB, "When?");
    const second = answer(first, CREATOR, "Soon");
    const { user } = await open();
    await waitFor(() => expect(said()).toEqual(["When?", "@0x0000…00b2 Soon"]));

    await press(user, "Soon", /^Reply to Aurora Compute$/);
    expect(field("Reply to Aurora Compute")).toHaveFocus();
    await user.keyboard("How soon?");
    await user.click(within(the("Soon")).getByRole("button", { name: "Reply" }));

    await waitFor(() => expect(said()).toEqual(["When?", "@0x0000…00b2 Soon", "@Aurora Compute How soon?"]));
    expect(server.post).toHaveBeenCalledWith("token", campaign.address, "How soon?", second.id);
    expect(screen.queryByRole("textbox", { name: /^Reply/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "2 replies" })).toBeInTheDocument();
  });

  it("show the first ones, and the others when asked", async () => {
    long();
    const { user } = await open();
    await user.click(await screen.findByRole("button", { name: "Show 2 more replies" }));
    await waitFor(() => expect(said()).toHaveLength(6));
    expect(server.replies).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("button", { name: /^Show/ })).not.toBeInTheDocument();
  });

  it("do not promise more than there are, when some were taken away in the meantime", async () => {
    long();
    const { user } = await open();
    const more = await screen.findByRole("button", { name: "Show 2 more replies" });
    stored.pop();
    await user.click(more);
    await waitFor(() => expect(said()).toHaveLength(5));
    expect(screen.queryByRole("button", { name: /^Show/ })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "4 replies" })).toBeInTheDocument();
  });

  it("have mine at the end, while the ones before it are not shown", async () => {
    long();
    const { user } = await open();
    await screen.findByRole("button", { name: "Show 2 more replies" });
    await press(user, "one", /^Reply to/);
    await user.keyboard("Thanks{Control>}{Enter}{/Control}");
    await waitFor(() => expect(said().at(-1)).toBe("@Aurora Compute Thanks"));
    expect(said()).toHaveLength(5);
    // At no time was there another number.
    expect(screen.getByRole("button", { name: "6 replies" })).toBeInTheDocument();
    await waitFor(() => expect(server.comments).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("button", { name: "6 replies" })).toBeInTheDocument();
    // The same words again are the same comment for the server.
    server.post.mockImplementationOnce(async () => given(stored.at(-1)!) as CommentDto);
    await press(user, "one", /^Reply to/);
    await user.keyboard("Thanks{Control>}{Enter}{/Control}");
    await waitFor(() => expect(screen.queryByRole("textbox", { name: /^Reply/ })).not.toBeInTheDocument());
    expect(said()).toHaveLength(5);
    await user.click(await screen.findByRole("button", { name: "Show 2 more replies" }));
    await waitFor(() => expect(said()).toHaveLength(7));
    expect(said().filter((text) => text.endsWith("Thanks"))).toHaveLength(1);
  });

  it("are shown even when the list does not come after that", async () => {
    long();
    const { user } = await open();
    await user.click(await screen.findByRole("button", { name: "5 replies" }));
    await press(user, "When?", /^Reply to/);
    await user.keyboard("Well?");
    server.comments.mockRejectedValue(new ApiError("network_error", "", 0));
    await user.click(within(the("When?")).getByRole("button", { name: "Reply" }));

    // The thread was folded. Whoever writes in it wants to see that it is there.
    await waitFor(() => expect(said().at(-1)).toBe("@0x0000…00b2 Well?"));
    expect(screen.getByRole("button", { name: "6 replies" })).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByRole("button", { name: "Show 2 more replies" })).toBeInTheDocument();
  });

  // The page has the last ten. With an eleventh the oldest is off it, and somebody may be writing there.
  it("can be written to the end, whatever others say in the meantime", async () => {
    say(BOB, "Old one");
    const { user, readAgain } = await open();
    await press(user, "Old one", /^Reply to/);
    await user.keyboard("I am sti");

    const read = server.comments.getMockImplementation()!;
    server.comments.mockImplementation(async (...args) => {
      const { comments, total } = await read(...args);
      return { comments: comments.slice(0, 1), total, next: "older" };
    });
    say(CREATOR, "New one", { likes: 1 });
    await readAgain();
    await waitFor(() => expect(said()).toEqual(["New one", "Old one"]));
    expect(field("Reply to 0x0000…00b2")).toHaveFocus();
    await user.keyboard("ll here{Control>}{Enter}{/Control}");
    await waitFor(() => expect(said()).toEqual(["New one", "Old one", "@0x0000…00b2 I am still here"]));

    await user.click(screen.getByRole("combobox", { name: "Order of comments" }));
    await user.click(await screen.findByRole("option", { name: "Most liked" }));
    await waitFor(() => expect(said()).toEqual(["New one"]));
  });

  it("can be asked for again when they did not come", async () => {
    long();
    server.replies.mockRejectedValue(new ApiError("network_error", "", 0));
    const { user } = await open();
    await user.click(await screen.findByRole("button", { name: "Show 2 more replies" }));
    const again = await screen.findByRole("button", { name: "The other replies did not load. Try again" });
    server.replies.mockImplementation(async (id) => ({ replies: repliesTo(id).map(given) }));
    await user.click(again);
    await waitFor(() => expect(said()).toHaveLength(6));
  });

  it("can be folded", async () => {
    long();
    const { user } = await open();
    const fold = await screen.findByRole("button", { name: "5 replies" });
    expect(fold).toHaveAttribute("aria-expanded", "true");
    await user.click(fold);
    expect(said()).toEqual(["When?"]);
    await user.click(fold);
    expect(said()).toHaveLength(4);
  });

  it("do not close the field of the next one, when they are slow", async () => {
    answer(say(BOB, "When?"), CREATOR, "Soon");
    let done!: () => void;
    const save = server.post.getMockImplementation()!;
    server.post.mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => (done = resolve));
      return save(...args);
    });
    const { user } = await open();
    await screen.findByText("When?");
    await press(user, "When?", /^Reply to/);
    await user.keyboard("First{Control>}{Enter}{/Control}");
    await press(user, "Soon", /^Reply to/);
    await user.keyboard("Second");
    await act(async () => done());
    await waitFor(() => expect(said()).toContain("@0x0000…00b2 First"));
    expect(field("Reply to Aurora Compute")).toHaveValue("Second");
  });

  it("do not have to be written after all", async () => {
    say(BOB, "When?");
    const { user } = await open();
    await press(user, "When?", /^Reply to/);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("textbox", { name: /^Reply/ })).not.toBeInTheDocument();
    await press(user, "When?", /^Reply to/);
    await user.keyboard("Hm{Escape}");
    expect(field("Reply to 0x0000…00b2")).toHaveValue("Hm");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("textbox", { name: /^Reply/ })).not.toBeInTheDocument();
  });
});

describe("likes", () => {
  const like = (text: string) => within(the(text)).getAllByRole("button", { name: /^Like/ })[0];

  it("count at once, and can be taken back", async () => {
    say(BOB, "I am in", { likes: 2 });
    let done!: () => void;
    const { user } = await open();
    await waitFor(() => expect(like("I am in")).toHaveAccessibleName("Like (2 likes)"));
    const save = server.like.getMockImplementation()!;
    server.like.mockImplementationOnce(async (...args) => {
      await new Promise<void>((resolve) => (done = resolve));
      return save(...args);
    });

    await user.click(like("I am in"));
    expect(like("I am in")).toHaveAccessibleName("Like (3 likes)");
    expect(like("I am in")).toHaveAttribute("aria-pressed", "true");
    // Whoever presses twice has pressed once.
    await user.click(like("I am in"));
    expect(server.like).toHaveBeenCalledTimes(1);

    await act(async () => done());
    expect(like("I am in")).toHaveAccessibleName("Like (3 likes)");
    // Otherwise it could move from under the cursor.
    expect(server.comments).toHaveBeenCalledTimes(1);
    await user.click(like("I am in"));
    expect(server.like).toHaveBeenLastCalledWith("token", "1", false);
    await waitFor(() => expect(like("I am in")).toHaveAttribute("aria-pressed", "false"));
    expect(like("I am in")).toHaveAccessibleName("Like (2 likes)");
  });

  it("of others are added to mine", async () => {
    say(BOB, "I am in");
    const { user, readAgain } = await open();
    await screen.findByText("I am in");
    await user.click(like("I am in"));
    await waitFor(() => expect(server.like).toHaveBeenCalled());
    stored[0].likes = 7;
    await readAgain();
    await waitFor(() => expect(like("I am in")).toHaveAccessibleName("Like (7 likes)"));
    expect(like("I am in")).toHaveAttribute("aria-pressed", "true");
  });

  it("are still there after a look at another tab", async () => {
    say(BOB, "I am in");
    const { user, client, unmount } = await open();
    await screen.findByText("I am in");
    await user.click(like("I am in"));
    await waitFor(() => expect(stored[0].liked).toBe(true));
    unmount();
    await open(client);
    await waitFor(() => expect(like("I am in")).toHaveAttribute("aria-pressed", "true"));
  });

  it("go back when the server did not take them, and it says so", async () => {
    say(BOB, "I am in");
    server.like.mockRejectedValue(new ApiError("network_error", "", 0));
    const { user } = await open();
    await screen.findByText("I am in");
    await user.click(like("I am in"));
    expect(await screen.findByText("Like failed")).toBeInTheDocument();
    expect(like("I am in")).toHaveAccessibleName("Like (0 likes)");
    expect(like("I am in")).toHaveAttribute("aria-pressed", "false");
  });

  it("go back when the account did not sign in", async () => {
    say(BOB, "I am in");
    signedInAs.mockRejectedValue(new NotSignedIn(new Error("no")));
    const { user } = await open();
    await screen.findByText("I am in");
    await user.click(like("I am in"));
    await waitFor(() => expect(like("I am in")).toHaveAttribute("aria-pressed", "false"));
    expect(screen.queryByText("Like failed")).not.toBeInTheDocument();
  });

  it("need a wallet", async () => {
    me = undefined;
    say(BOB, "I am in");
    const { user } = await open();
    await screen.findByText("I am in");
    await user.click(like("I am in"));
    expect(connect).toHaveBeenCalled();
    expect(like("I am in")).toHaveAttribute("aria-pressed", "false");
  });
});

describe("taking a comment away", () => {
  const items = async (user: ReturnType<typeof userEvent.setup>, text: string) => {
    await press(user, text, /^More about/);
    const menu = await screen.findByRole("dialog", { name: "More" });
    const all = [...within(menu).getAllByRole("link"), ...within(menu).getAllByRole("button")].map((e) => e.textContent);
    await user.keyboard("{Escape}");
    return all;
  };

  it("is for its author, for the creator and for moderators", async () => {
    say(BOB, "Theirs");
    say(ANN, "Mine");
    const { user, rerender } = await open();
    await screen.findByText("Mine");
    expect(await items(user, "Mine")).toEqual(["View account", "Copy address", "Delete"]);
    expect(await items(user, "Theirs")).toEqual(["View account", "Copy address"]);

    isModerator.mockImplementation((account) => account === ANN);
    expect(await items(user, "Theirs")).toEqual(["View account", "Copy address", "Remove"]);

    me = CREATOR;
    rerender();
    await screen.findByText("Theirs");
    expect(await items(user, "Theirs")).toEqual(["View account", "Copy address", "Remove"]);

    me = undefined;
    rerender();
    await screen.findByText("Theirs");
    expect(await items(user, "Theirs")).toEqual(["View account", "Copy address"]);
  });

  it("asks first, and then it is gone", async () => {
    const { user } = await open();
    await user.type(field(), "Oops");
    await user.click(post());
    await waitFor(() => expect(said()).toEqual(["Oops"]));

    await choose(user, "Oops", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete this comment?" });
    expect(dialog).toHaveTextContent("Nobody will be able to read it again, and this can't be undone.");
    expect(dialog).not.toHaveTextContent(/People will see|The replies/);
    expect(server.remove).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(server.remove).toHaveBeenCalledWith("token", "1");
    expect(said()).toEqual([]);
    expect(screen.getByText("No comments yet")).toBeInTheDocument();
  });

  it("takes away a comment that its author was about to answer", async () => {
    say(ANN, "Mine");
    const { user } = await open();
    await screen.findByText("Mine");
    await press(user, "Mine", /^Reply to/);
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await choose(user, "Mine", "Delete");
    await user.click(within(await screen.findByRole("dialog", { name: /^Delete/ })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(said()).toEqual([]);
  });

  it("takes away a reply that was written just now", async () => {
    say(BOB, "When?");
    const { user } = await open();
    await screen.findByText("When?");
    await press(user, "When?", /^Reply to/);
    await user.keyboard("Oops{Control>}{Enter}{/Control}");
    await waitFor(() => expect(said()).toEqual(["When?", "@0x0000…00b2 Oops"]));
    await choose(user, "Oops", "Delete");
    await user.click(within(await screen.findByRole("dialog", { name: /^Delete/ })).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(said()).toEqual(["When?"]));
    expect(screen.queryByRole("button", { name: /repl(y|ies)$/ })).not.toBeInTheDocument();
  });

  it("says what stays of it", async () => {
    me = CREATOR;
    const theirs = say(BOB, "Bad words");
    const mine = say(CREATOR, "Welcome");
    answer(mine, BOB, "Thanks");
    answer(theirs, ANN, "Hey");
    const { user } = await open();
    await screen.findByText("Bad words");

    await choose(user, "Welcome", "Delete");
    expect(await screen.findByRole("dialog")).toHaveTextContent("The replies to it stay.");
    await user.click(screen.getByRole("button", { name: "Cancel" }));

    await choose(user, "Bad words", "Remove");
    const dialog = await screen.findByRole("dialog", { name: "Remove this comment?" });
    expect(dialog).toHaveTextContent("People will see that you removed a comment here.");
    await user.click(within(dialog).getByRole("button", { name: "Remove" }));
    await waitFor(() => expect(said()).toContain("Removed by the creator"));
    expect(said()).not.toContain("Bad words");
  });

  it("stays open and says why when the server does not do it", async () => {
    say(ANN, "Mine");
    server.remove.mockRejectedValueOnce(new ApiError("network_error", "", 0));
    const { user } = await open();
    await screen.findByText("Mine");
    await choose(user, "Mine", "Delete");
    const dialog = await screen.findByRole("dialog", { name: "Delete this comment?" });
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Our server did not answer. Try again in a minute.");
    // Behind the window, where only eyes can find it.
    expect(screen.getByText("Mine", { selector: "article p" })).toBeInTheDocument();
    await user.click(within(dialog).getByRole("button", { name: "Delete" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(said()).toEqual([]);
  });
});
