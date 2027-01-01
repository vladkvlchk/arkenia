import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { UserRejectedRequestError } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { ApiError, api, buildUpdateMessage, type SignedUpdate, type UpdateDto } from "@/lib/api/client";
import { activeChain } from "@/lib/config";
import { useUpdates } from "@/lib/hooks/updates";
import { Updates } from "./updates";

/**
 * The updates with everything that belongs to them, against a server made for this. An update cannot be taken back, so
 * what is tested is what would post the wrong one, or two of them, or lose the words of one that did not get through.
 */
const { signMessageAsync } = vi.hoisted(() => ({ signMessageAsync: vi.fn() }));

vi.mock("@/shared/config", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/shared/config")>()),
  API_ENABLED: true,
}));
vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ address: CREATOR, status: "connected" }) }));
vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
  useSignMessage: () => ({ signMessageAsync }),
}));

const CREATOR = `0x${"c3".repeat(20)}` as const;
const campaign = { address: `0x${"ca".repeat(20)}` as const, name: "Aurora Compute" };
/** The clock of the server. The one of this device says something else. */
const SERVER_TIME = "2026-12-24T09:00:00.000Z";
const SILENT = new ApiError("network_error", "The server could not be reached", 0);
/** The same, for what only reads. */
const SILENT_READ = new ApiError("network_error", "The server could not be reached", 0, true);

// The server
let stored: UpdateDto[];
const tell = (body: string, createdAt = SERVER_TIME) => {
  const update = { id: `${stored.length + 1}`, createdAt, body };
  stored.unshift(update);
  return update;
};
const server = {
  updates: vi.spyOn(api, "updates"),
  post: vi.spyOn(api, "postUpdate"),
  time: vi.spyOn(api, "detailsForSigning"),
};
const posted = () => server.post.mock.calls.map(([, update]) => update);

beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
  stored = [];
  server.updates.mockImplementation(async () => ({ updates: [...stored] }));
  server.post.mockImplementation(async (_, { body }: SignedUpdate) => tell(body));
  server.time.mockResolvedValue({ metadata: {} as never, serverTime: SERVER_TIME });
  signMessageAsync.mockImplementation(async () => `0x${signMessageAsync.mock.calls.length}`);
});

// The page
function Page({ isCreator }: { isCreator: boolean }) {
  return <Updates campaign={campaign} updates={useUpdates(campaign.address)} isCreator={isCreator} />;
}
async function open({ isCreator = true } = {}) {
  const user = userEvent.setup();
  const client = new QueryClient({ defaultOptions: { queries: { retryDelay: 1 } } });
  const view = render(
    <QueryClientProvider client={client}>
      <ToastProvider>
        <Page isCreator={isCreator} />
      </ToastProvider>
    </QueryClientProvider>
  );
  const nothing = () => screen.queryByRole("heading", { name: /^(No updates yet|Couldn’t load this data)$/ });
  await waitFor(() => expect(nothing() ?? screen.queryAllByRole("listitem")[0]).toBeInTheDocument());
  return { user, ...view };
}
type User = Awaited<ReturnType<typeof open>>["user"];
const texts = () => screen.queryAllByRole("listitem", { hidden: true }).map((item) => item.querySelector("p")?.textContent).filter(Boolean);
const press = (user: User, name: string) => user.click(screen.getByRole("button", { name }));
const field = () => screen.getByRole("textbox", { name: "Text" });
const submit = () => screen.getByRole("button", { name: "Sign and post" });
async function write(user: User, text: string) {
  await press(user, "Write an update");
  await user.type(field(), text);
  await user.click(submit());
}

describe("reading", () => {
  it("shows the newest first, each with its day and its lines", async () => {
    tell("Round 1 is at work.", "2026-11-02T08:30:00.000Z");
    tell("Profit is in.\n\nClaim it.", "2026-12-23T17:05:00.000Z");
    await open({ isCreator: false });
    expect(texts()).toEqual(["Profit is in.\n\nClaim it.", "Round 1 is at work."]);
    expect(screen.getByText("23 Dec 2026, 17:05")).toHaveAttribute("datetime", "2026-12-23T17:05:00.000Z");
  });

  it("gets the older ones when asked", async () => {
    server.updates.mockImplementation(async (_, before) =>
      before ? { updates: [{ id: "1", createdAt: SERVER_TIME, body: "Old" }] } : { updates: [{ id: "2", createdAt: SERVER_TIME, body: "New" }], next: "2" }
    );
    const { user } = await open({ isCreator: false });
    expect(texts()).toEqual(["New"]);
    await press(user, "Show more");
    await waitFor(() => expect(texts()).toEqual(["New", "Old"]));
    expect(server.updates).toHaveBeenLastCalledWith(campaign.address, "2");
    expect(screen.queryByRole("button", { name: "Show more" })).not.toBeInTheDocument();
  });

  it("says when the older ones did not come", async () => {
    server.updates.mockResolvedValue({ updates: [{ id: "2", createdAt: SERVER_TIME, body: "New" }], next: "2" });
    const { user } = await open({ isCreator: false });
    server.updates.mockRejectedValue(SILENT);
    await press(user, "Show more");
    expect(await screen.findByRole("alert")).toHaveTextContent("Our server did not answer. Try again in a minute.");
    expect(texts()).toEqual(["New"]);
    expect(screen.getByRole("button", { name: "Show more" })).toBeEnabled();
  });

  it("does not say that there are none when nobody has said so", async () => {
    server.updates.mockRejectedValue(SILENT);
    const { user } = await open({ isCreator: false });
    expect(screen.queryByText("No updates yet")).not.toBeInTheDocument();
    server.updates.mockResolvedValue({ updates: [{ id: "1", createdAt: SERVER_TIME, body: "Here" }] });
    await press(user, "Retry");
    await waitFor(() => expect(texts()).toEqual(["Here"]));
  });

  it("lets nobody write but the creator", async () => {
    const { unmount } = await open({ isCreator: false });
    expect(screen.queryByRole("button", { name: "Write an update" })).not.toBeInTheDocument();
    unmount();
    tell("Hello");
    await open({ isCreator: false });
    expect(screen.queryByRole("button", { name: "Write an update" })).not.toBeInTheDocument();
  });
});

describe("writing", () => {
  it("posts what the wallet has signed, by the clock of the server", async () => {
    const { user } = await open();
    await write(user, "  Round 1 is at work.{Enter}{Enter}The racks are in. ");

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("Everyone can read your update now.");
    const body = "Round 1 is at work.\n\nThe racks are in.";
    const message = buildUpdateMessage({ chainId: activeChain.id, campaign: campaign.address, issuedAt: SERVER_TIME, body });
    expect(signMessageAsync.mock.calls).toEqual([[{ account: CREATOR, message }]]);
    expect(server.post.mock.calls).toEqual([[campaign.address, { body, issuedAt: SERVER_TIME, signature: "0x1" }]]);
  });

  it("shows it at once, and begins the next one with an empty field", async () => {
    tell("The first");
    const { user } = await open();
    server.updates.mockReturnValue(new Promise(() => {}));
    await write(user, "The second");
    await screen.findByRole("dialog", { name: "Done" });
    expect(texts()).toEqual(["The second", "The first"]);
    await user.click(within(screen.getByRole("dialog")).getAllByRole("button", { name: "Close" })[0]);
    await press(user, "Write an update");
    expect(field()).toHaveValue("");
  });

  it("shows what was posted elsewhere in the meantime too", async () => {
    const { user } = await open();
    tell("From my phone");
    await write(user, "From my desk");
    await waitFor(() => expect(texts()).toEqual(["From my desk", "From my phone"]));
  });

  it("does not show one twice that the server had already", async () => {
    const known = tell("Said before");
    const { user } = await open();
    server.updates.mockReturnValue(new Promise(() => {}));
    server.post.mockResolvedValue(known);
    await write(user, "Said before");
    await screen.findByRole("dialog", { name: "Done" });
    expect(texts()).toEqual(["Said before"]);
  });

  it("asks for words, and not for too many of them", async () => {
    const { user } = await open();
    await press(user, "Write an update");
    expect(submit()).toBeDisabled();
    await user.type(field(), "   ");
    expect(submit()).toBeDisabled();
    await user.clear(field());
    await user.click(field());
    await user.paste(` ${"a".repeat(2000)} `);
    expect(submit()).toBeEnabled();
    expect(screen.getByText("2 000 / 2 000")).toBeInTheDocument();
    await user.paste("a");
    expect(submit()).toBeDisabled();
    expect(field()).toBeInvalid();
    expect(screen.getByRole("alert")).toHaveTextContent("Too long.");
  });

  it("keeps the words of one who changes their mind", async () => {
    const { user, unmount } = await open();
    signMessageAsync.mockRejectedValueOnce(new UserRejectedRequestError(new Error("no")));
    await write(user, "Not sure");
    expect(await screen.findByText("Update cancelled")).toBeInTheDocument();
    expect(field()).toHaveValue("Not sure");
    expect(server.post).not.toHaveBeenCalled();
    // A phone may load the page again after a visit to the wallet.
    unmount();
    const again = await open();
    await press(again.user, "Write an update");
    expect(field()).toHaveValue("Not sure");
  });
});

describe("when something is wrong with the server", () => {
  /** The answer may be lost, and not the update. The server knows it by its words, so asking again is safe. */
  it("sends the same signature again, without the wallet", async () => {
    const { user } = await open();
    server.post.mockRejectedValueOnce(SILENT);
    await write(user, "Hello");
    expect(await screen.findByRole("dialog", { name: "Not confirmed yet" })).toHaveTextContent("your update may be public already");
    await press(user, "Try again");
    await user.click(submit());
    await screen.findByRole("dialog", { name: "Done" });
    expect(signMessageAsync).toHaveBeenCalledTimes(1);
    expect(posted()[1]).toEqual(posted()[0]);
  });

  it("asks for another signature for other words", async () => {
    const { user } = await open();
    server.post.mockRejectedValueOnce(SILENT);
    await write(user, "Hello");
    await screen.findByRole("dialog", { name: "Not confirmed yet" });
    await press(user, "Try again");
    await user.type(field(), " again");
    await user.click(submit());
    await screen.findByRole("dialog", { name: "Done" });
    expect(posted().map(({ body, signature }) => [body, signature])).toEqual([["Hello", "0x1"], ["Hello again", "0x2"]]);
  });

  it("does not send again what was refused", async () => {
    const { user } = await open();
    server.post.mockRejectedValueOnce(new ApiError("stale_auth", "too old", 401));
    await write(user, "Hello");
    await screen.findByRole("dialog", { name: "Update failed" });
    await press(user, "Try again");
    await user.click(submit());
    await screen.findByRole("dialog", { name: "Done" });
    expect(posted().map(({ signature }) => signature)).toEqual(["0x1", "0x2"]);
  });

  it("does not open the wallet for nothing", async () => {
    const { user } = await open();
    server.time.mockRejectedValue(SILENT_READ);
    await write(user, "Hello");
    // Nothing was sent, so there is no doubt to tell about.
    expect(await screen.findByRole("dialog", { name: "Update failed" })).toHaveTextContent("Our server did not answer. Try again in a minute.");
    expect(signMessageAsync).not.toHaveBeenCalled();
  });
});

describe("the first update", () => {
  it("can be written where it says that there are none", async () => {
    const { user } = await open();
    expect(screen.getByRole("heading", { name: "No updates yet" })).toBeInTheDocument();
    await write(user, "Hello");
    // The words about nothing are gone by now, and the window that stood in them is not.
    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    await waitFor(() => expect(texts()).toEqual(["Hello"]));
  });

  it("is told about even when the window is closed", async () => {
    const { user } = await open();
    let sign!: (signature: string) => void;
    signMessageAsync.mockReturnValue(new Promise((resolve) => (sign = resolve)));
    await write(user, "Hello");
    await press(user, "Cancel");
    expect(server.post).not.toHaveBeenCalled();
    await act(async () => sign("0x1"));
    expect(await screen.findByText("Update confirmed")).toBeInTheDocument();
  });
});
