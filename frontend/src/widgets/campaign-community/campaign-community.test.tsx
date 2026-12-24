import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError, type HolderDto, type HoldersDto } from "@/lib/api/client";
import type { CommentsView } from "@/lib/hooks/comments";
import { CampaignCommunity } from "./campaign-community";

/** Investors look here for who else is in, and how much of it is one person's: it must say so, or say nothing. */
const refetch = vi.hoisted(() => vi.fn(async () => {}));
let answer: { data?: HoldersDto; error?: Error; isLoading?: boolean };
let comments: { data?: object; total?: number; error?: Error };
let me: string | undefined;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ address: me }) }));
vi.mock("@/lib/hooks/api", () => ({ useApiHolders: () => ({ isLoading: false, error: null, refetch, ...answer }) }));
vi.mock("@/lib/hooks/comments", () => ({ useComments: () => ({ error: null, ...comments }) }));
vi.mock("@/features/comments/comments", () => ({
  Comments: ({ view, onViewChange }: { view: CommentsView; onViewChange: (view: CommentsView) => void }) => (
    <button onClick={() => onViewChange({ ...view, sort: "top" })}>comments, {view.sort}</button>
  ),
}));

const account = (n: number) => `0x${n.toString(16).padStart(40, "0")}` as const;
const CREATOR = account(0xc);
const campaign = { address: account(0xa), name: "Aurora", creator: { address: CREATOR } };

const holder = (n: number, refundable: number, shares: number, change: Partial<HolderDto> = {}): HolderDto => ({
  account: account(n),
  refundable,
  shares,
  claimable: 0,
  claimed: 0,
  part: (refundable + shares) / 1000,
  ...change,
});
const holders = (...rows: HolderDto[]): HoldersDto => ({ holders: rows, total: rows.length, inPool: rows.length });

const show = () => render(<CampaignCommunity campaign={campaign} />);
const rows = () =>
  screen
    .getAllByRole("row")
    .slice(1)
    .map((row) => within(row).getAllByRole("cell").map((cell) => cell.textContent));
const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
const chosen = () => screen.getByRole("tab", { selected: true }).textContent;
const openHolders = () => userEvent.click(screen.getByRole("tab", { name: "Top holders" }));
const openPositions = () => userEvent.click(screen.getByRole("tab", { name: "Positions" }));

beforeEach(() => {
  me = account(2);
  comments = { data: {}, total: 1200 };
  answer = {
    data: holders(
      holder(1, 500, 100.5, { claimed: 7, claimable: 0.5 }),
      holder(2, 0, 250),
      holder(0xc, 149.5, 0, { claimable: 90 })
    ),
  };
});

describe("Comments", () => {
  it("are what is open, with how many there are", () => {
    show();
    expect(tabs()).toEqual(["Comments (1\u00A0200)", "Top holders", "Positions"]);
    expect(chosen()).toMatch(/^Comments/);
    expect(screen.getByText("comments, newest")).toBeInTheDocument();
  });

  it("have no number as long as there are none, or nobody knows", () => {
    comments = { data: {}, total: 0 };
    const { rerender } = show();
    expect(tabs()[0]).toBe("Comments");
    comments = { error: new ApiError("network_error", "", 0) };
    rerender(<CampaignCommunity campaign={campaign} />);
    expect(tabs()[0]).toBe("Comments");
  });

  it("are still in the chosen order after a look at the holders", async () => {
    show();
    await userEvent.click(screen.getByText("comments, newest"));
    await openHolders();
    await userEvent.click(screen.getByRole("tab", { name: /^Comments/ }));
    expect(screen.getByText("comments, top")).toBeInTheDocument();
  });

  it("are not there when the server is older than the page", async () => {
    comments = { error: new ApiError("http_404", "", 404) };
    show();
    expect(tabs()).toEqual(["Top holders", "Positions"]);
    expect(chosen()).toBe("Top holders");
    expect(rows()).toHaveLength(3);
    await openPositions();
    expect(chosen()).toBe("Positions");
  });

  // Somebody may be writing there.
  it("stay once there was an answer, whatever the server says later", () => {
    comments = { data: {}, total: 3, error: new ApiError("http_404", "", 404) };
    show();
    expect(chosen()).toBe("Comments (3)");
  });
});

describe("Top holders", () => {
  beforeEach(() => void (comments = { error: new ApiError("http_404", "", 404) }));

  it("has the largest first, with what part of all they have", () => {
    show();
    expect(rows()).toEqual([
      ["1", "0x0000…0001", expect.stringMatching(/^600\.50/), "60.05%"],
      ["2", "0x0000…0002You", expect.stringMatching(/^250/), "25%"],
      ["3", "0x0000…000cCreator", expect.stringMatching(/^149\.50/), "14.95%"],
    ]);
  });

  it("leads to the account of each", () => {
    show();
    expect(screen.getByRole("link", { name: "0x0000…0001" })).toHaveAttribute("href", `/profile/${account(1)}`);
  });

  it("shows ten, and the rest when asked", async () => {
    answer = { data: holders(...Array.from({ length: 12 }, (_, i) => holder(i + 20, 12 - i, 0))) };
    show();
    expect(rows()).toHaveLength(10);
    await userEvent.click(screen.getByRole("button", { name: "Show more" }));
    expect(rows()).toHaveLength(12);
    expect(screen.queryByText("The rest is not shown.")).not.toBeInTheDocument();
  });

  it("says that there are more than the server gave", () => {
    answer = { data: { ...holders(holder(1, 5, 0)), total: 900 } };
    show();
    expect(screen.getByText("The rest is not shown.")).toBeInTheDocument();
  });
});

describe("Positions", () => {
  it("has what each of them has, those with the most shares first", async () => {
    show();
    await openPositions();
    expect(rows()).toEqual([
      ["0x0000…0002You", "0", "250", "0"],
      ["0x0000…0001", "500", "100.50", "7.50"],
      ["0x0000…000cCreator", "149.50", "0", "90"],
    ]);
  });

  it("can be sorted by what they have made, claimed or not", async () => {
    show();
    await openPositions();
    await userEvent.click(screen.getByRole("button", { name: "Profit" }));
    expect(rows().map((r) => r[3])).toEqual(["90", "7.50", "0"]);
  });
});

describe("without holders", () => {
  beforeEach(() => void (comments = { error: new ApiError("http_404", "", 404) }));

  it("says that there are none when the server says so", () => {
    answer = { data: holders() };
    show();
    expect(screen.getByText("No holders yet")).toBeInTheDocument();
  });

  it("does not say so when the server says nothing", async () => {
    answer = { error: new ApiError("network_error", "", 0) };
    show();
    expect(screen.queryByText("No holders yet")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });

  // The first seconds of a campaign, and a server that is older than the page.
  it.each(["unknown_campaign", "http_404"])("is not there at all when the server answers %s", (code) => {
    answer = { error: new ApiError(code, "", 404) };
    const { container } = show();
    expect(container).toBeEmptyDOMElement();
  });
});
