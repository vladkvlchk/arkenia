import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Campaign } from "@/entities/campaign";
import { CampaignGrid } from "./campaign-grid";
import { CampaignTable } from "./campaign-table";
import { NoCampaigns } from "./no-campaigns";
import { ViewSwitch } from "./view-switch";

const factory = vi.hoisted(() => ({ isPaused: false }));
vi.mock("@/lib/hooks/campaign", () => ({ useIsCreationPaused: () => factory.isPaused }));
beforeEach(() => void (factory.isPaused = false));

function campaign(overrides: Partial<Campaign> & { address: `0x${string}` }): Campaign {
  return {
    name: "Aurora Compute",
    description: "Distributed GPU cycles.",
    creator: { address: "0x9999999999999999999999999999999999999999" },
    status: "returning",
    poolClosed: false,
    poolBalance: 300,
    totalDeposited: 1200,
    totalWithdrawn: 900,
    totalReturned: 210,
    cohortCount: 1,
    believers: 4,
    createdAt: "2026-07-10T18:11:06.000Z",
    ...overrides,
  };
}

const A = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
const B = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;
const C = "0xcccccccccccccccccccccccccccccccccccccccc" as const;
const NAMES = ["Aurora Compute", "Meridian Yield", "Tessellate Labs"];
const THREE = [A, B, C].map((address, i) => campaign({ address, name: NAMES[i] }));

const table = (props: Partial<React.ComponentProps<typeof CampaignTable>> = {}) =>
  render(
    <CampaignTable
      campaigns={THREE}
      sorting={{ by: "recent", descending: true }}
      onSortingChange={vi.fn()}
      action="Details"
      {...props}
    />
  );

/** The names of the columns that sort when they are clicked. */
const sortable = () =>
  screen
    .getAllByRole("columnheader")
    .filter((th) => within(th).queryByRole("button"))
    .map((th) => th.textContent);

describe("the two views of the campaigns", () => {
  it("show the same campaigns, and each leads to its own page", () => {
    for (const view of [<CampaignGrid key="cards" campaigns={THREE} />, null]) {
      const { unmount } = view ? render(view) : table();
      THREE.forEach(({ name, address }) => {
        expect(screen.getByRole("link", { name })).toHaveAttribute("href", `/campaign/${address}`);
      });
      unmount();
    }
  });

  it("are cards without a table, or a table", () => {
    render(<CampaignGrid campaigns={THREE} />);

    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });
});

describe("CampaignTable", () => {
  // A header that looks clickable and does nothing is worse than a plain one.
  it("offers buttons for exactly the columns that sort", () => {
    table();

    expect(sortable()).toEqual(["Deposited", "Sent to work", "Profit returned", "Investors", "Created"]);
  });

  it("sorts by status and leaves out the date where the page has no filter for it", () => {
    table({ short: true });

    expect(sortable()).toEqual(["Status", "Deposited", "Sent to work", "Profit returned", "Investors"]);
  });

  it("begins with the largest, and turns round at the second click", async () => {
    const user = userEvent.setup();
    const onSortingChange = vi.fn();
    const { rerender } = table({ onSortingChange });

    await user.click(screen.getByRole("button", { name: "Deposited" }));
    expect(onSortingChange).toHaveBeenLastCalledWith({ by: "top", descending: true });

    rerender(
      <CampaignTable
        campaigns={THREE}
        sorting={{ by: "top", descending: true }}
        onSortingChange={onSortingChange}
        action="Details"
      />
    );
    await user.click(screen.getByRole("button", { name: "Deposited" }));
    expect(onSortingChange).toHaveBeenLastCalledWith({ by: "top", descending: false });
  });

  // Screen readers announce the sorted column through aria-sort; without it the arrow is the
  // only signal, and it is decorative.
  it("marks the active column as sorted, and only that column", () => {
    table({ sorting: { by: "returned", descending: true } });

    const sorted = screen.getAllByRole("columnheader").filter((h) => h.getAttribute("aria-sort"));

    expect(sorted).toHaveLength(1);
    expect(sorted[0]).toHaveTextContent("Profit returned");
    expect(sorted[0]).toHaveAttribute("aria-sort", "descending");
  });

  // "Details" thirty times over tells somebody who only hears the page nothing.
  it("says in every button which campaign it is about", () => {
    table({ action: "Manage" });

    expect(screen.getByRole("link", { name: "Manage: Meridian Yield" })).toHaveAttribute("href", `/campaign/${B}`);
  });

  it("calls a campaign closed once it takes no deposits, whatever became of the money", () => {
    table({ campaigns: [campaign({ address: A }), campaign({ address: B, name: "Shut", poolClosed: true })] });

    const [, open, shut] = screen.getAllByRole("row");
    expect(within(open).getByText("Open")).toBeInTheDocument();
    expect(within(shut).getByText("Closed")).toBeInTheDocument();
  });
});

describe("ViewSwitch", () => {
  it("names the control and marks the current view", () => {
    render(<ViewSwitch value="table" onChange={vi.fn()} />);

    expect(screen.getByRole("tablist", { name: "List view" })).toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Table" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Cards" })).toHaveAttribute("aria-selected", "false");
  });

  it("reports the view the user picked", async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<ViewSwitch value="cards" onChange={onChange} />);

    await user.click(screen.getByRole("tab", { name: "Table" }));

    expect(onChange).toHaveBeenCalledWith("table");
  });
});

describe("NoCampaigns", () => {
  it("offers to clear a search only when there was one", async () => {
    const onClear = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(<NoCampaigns />);
    expect(screen.getByRole("heading")).toHaveTextContent("No campaigns yet");
    expect(screen.queryByRole("button")).not.toBeInTheDocument();

    rerender(<NoCampaigns onClear={onClear} />);
    expect(screen.getByRole("heading")).toHaveTextContent("No campaigns found");
    await user.click(screen.getByRole("button", { name: "Clear search" }));

    expect(onClear).toHaveBeenCalledTimes(1);
  });

  it("invites to start a campaign, unless new ones are paused", () => {
    const { rerender } = render(<NoCampaigns />);
    expect(screen.getByRole("link", { name: "Create a campaign" })).toHaveAttribute("href", "/create");

    factory.isPaused = true;
    for (const onClear of [undefined, vi.fn()]) {
      rerender(<NoCampaigns onClear={onClear} />);
      expect(screen.queryByRole("link")).not.toBeInTheDocument();
      expect(screen.queryByText(/start a campaign|be the first/)).not.toBeInTheDocument();
    }
  });
});
