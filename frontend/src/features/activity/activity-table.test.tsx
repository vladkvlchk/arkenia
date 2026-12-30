import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ActivityItem } from "@/entities/campaign";
import { ActivityTable } from "./activity-table";

/**
 * Every row says that something happened with money, and its link is what makes that checkable. A row under the
 * wrong name, or with somebody else's transaction, is worse than no row.
 */
const ACTOR = "0x1234567890abcdef1234567890abcdef12345678" as const;

const item = (id: string, change: Partial<ActivityItem> = {}): ActivityItem => ({
  id,
  type: "deposit",
  actor: ACTOR,
  amount: 250,
  txHash: `0x${id}`,
  at: "2026-03-12T14:03:00.000Z",
  ...change,
});

const table = (items: ActivityItem[], props: Partial<React.ComponentProps<typeof ActivityTable>> = {}) =>
  render(<ActivityTable items={items} step={20} {...props} />);

/** What the rows say under "Type". */
const types = () => screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")[1].textContent?.trim());

async function choose(select: string, option: string) {
  const user = userEvent.setup();
  await user.click(screen.getByRole("combobox", { name: select }));
  await user.click(screen.getByRole("option", { name: option }));
}

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-03-15T00:00:00.000Z") });
});
afterEach(() => vi.useRealTimers());

describe("ActivityTable", () => {
  it("explains what will be here, without anything to filter", () => {
    table([]);

    expect(screen.getByText("No activity yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox")).not.toBeInTheDocument();
  });

  /**
   * A return may go to all rounds at once, and one claim takes from all that somebody holds. The chain names no
   * round for these, and "round undefined" was what an earlier table made of it.
   */
  it("names every event, and its round where it has one", () => {
    table([
      item("1"),
      item("2", { type: "withdraw", cohortIndex: 3 }),
      item("3", { type: "return", cohortIndex: 3 }),
      item("4", { type: "return" }),
      item("5", { type: "claim" }),
      item("6", { type: "refund" }),
      item("7", { type: "close", amount: 0 }),
    ]);

    expect(types()).toEqual([
      "Deposit",
      "Sent to work round 3",
      "Profit returned round 3",
      "Profit returned all rounds",
      "Claim",
      "Refund",
      "Deposits closed",
    ]);
  });

  it("shows no amount where no money moved", () => {
    table([item("1", { type: "close", amount: 0 }), item("2")]);

    const [, close, deposit] = screen.getAllByRole("row");
    expect(within(close).getByText("—")).toBeInTheDocument();
    expect(deposit).toHaveTextContent(`250 ${TOKEN_SYMBOL}`);
  });

  // Rows come from a server that may be newer than the page. An unknown type once took the whole page down.
  it("survives an event that it does not know", () => {
    table([item("1"), item("2", { type: "airdrop" as ActivityItem["type"] }), item("3", { type: "refund" })]);

    expect(types()).toEqual(["Deposit", "airdrop", "Refund"]);
  });

  it("links each row to its own transaction, and names who made it", () => {
    table([item("aa"), item("bb")]);

    const links = screen.getAllByRole("link", { name: "View transaction" });
    expect(links.map((a) => a.getAttribute("href")?.split("/").pop())).toEqual(["0xaa", "0xbb"]);
    expect(screen.getAllByText("0x1234…5678")).toHaveLength(2);
  });

  it("keeps the exact time beside the readable one, and a dash for a missing one", () => {
    table([item("1"), item("2", { at: "" })]);

    const [, dated, undated] = screen.getAllByRole("row");
    expect(within(dated).getByText("12 Mar, 14:03").closest("time")).toHaveAttribute("dateTime", "2026-03-12T14:03:00.000Z");
    expect(within(undated).getAllByText("—").length).toBeGreaterThan(0);
    expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
  });
});

describe("ActivityTable filters", () => {
  const items = [
    item("1", { at: "2026-03-14T00:00:00.000Z" }),
    item("2", { at: "2026-03-13T00:00:00.000Z", type: "claim" }),
    item("3", { at: "2026-02-20T00:00:00.000Z", type: "claim" }),
  ];

  it("shows one type, or the last days, or both", async () => {
    table(items);

    await choose("Type", "Claim");
    expect(types()).toEqual(["Claim", "Claim"]);
    await choose("Period", "Last 7 days");
    expect(types()).toEqual(["Claim"]);
  });

  it("does not say that nothing has ever happened when a filter finds nothing", async () => {
    table(items);
    await choose("Type", "Refund");

    expect(screen.getByText("Nothing like that")).toBeInTheDocument();
    // There has to be a way back.
    await choose("Type", "All types");
    expect(types()).toHaveLength(3);
  });

  it("says how far it has looked when the server has more", async () => {
    table(items, { atLeast: true });
    await choose("Type", "Refund");

    expect(screen.getByText(/Not among the latest 3\./)).toBeInTheDocument();
  });

  // Trades are told on the premarket, and a type that never finds anything is a dead end.
  it("offers no types that a campaign never tells of", async () => {
    table(items);
    await userEvent.click(screen.getByRole("combobox", { name: "Type" }));

    const options = screen.getAllByRole("option").map((o) => o.textContent);
    expect(options).toContain("Deposits closed");
    expect(options).not.toContain("Bought shares");
  });
});
