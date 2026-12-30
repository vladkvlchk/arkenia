import { describe, expect, it } from "vitest";
import type { Campaign } from "@/entities/campaign";
import { listStateToSearch, readListState, selectCampaigns, type ListState } from "./list-state";

/**
 * What somebody chose on the page of campaigns stands in its address, so a link shows another person the same
 * list. An address can also be old, cut in half or typed by hand, and must never break the page.
 */
const read = (search: string) => readListState(new URLSearchParams(search));

const PLAIN: ListState = {
  query: "",
  status: "all",
  sorting: { by: "trending", descending: true },
  days: "7",
  view: "cards",
  page: 1,
};

describe("the address of the list", () => {
  it("is empty for the list as it comes", () => {
    expect(read("")).toEqual(PLAIN);
    expect(listStateToSearch(PLAIN)).toBe("");
  });

  it("says everything that was chosen, and is read back as it was", () => {
    const chosen: ListState = {
      query: "solar & wind",
      status: "closed",
      sorting: { by: "returned", descending: false },
      days: "30",
      view: "table",
      page: 3,
    };

    expect(read(listStateToSearch(chosen))).toEqual(chosen);
  });

  it.each(["status=returning", "sort=raised", "sort=toString", "days=8", "view=map", "page=0", "page=-2", "page=many"])(
    "leaves out what makes no sense: %s",
    (search) => {
      expect(read(search)).toEqual(PLAIN);
    }
  );
});

function campaign(name: string, change: Partial<Campaign> = {}): Campaign {
  return {
    address: `0x${name.toLowerCase().padEnd(40, "0")}` as `0x${string}`,
    name,
    description: "",
    creator: { address: "0x9999999999999999999999999999999999999999" },
    status: "open",
    poolClosed: false,
    poolBalance: 0,
    totalDeposited: 0,
    totalWithdrawn: 0,
    totalReturned: 0,
    cohortCount: 0,
    believers: 0,
    createdAt: "2026-07-10T00:00:00.000Z",
    ...change,
  };
}

const names = (campaigns: Campaign[], change: Partial<ListState> = {}) =>
  selectCampaigns(campaigns, { ...PLAIN, ...change }).map((c) => c.name);

describe("selectCampaigns", () => {
  const solar = campaign("Solar", { description: "Panels for three towns", totalDeposited: 10 });
  const wind = campaign("Wind", { poolClosed: true, totalDeposited: 30, creator: { address: `0x${"ab".repeat(20)}` } });
  const tide = campaign("Tide", { totalDeposited: 20 });
  const all = [solar, wind, tide];

  it("finds by name, description, address and creator, in any case", () => {
    expect(names(all, { query: "SOL" })).toEqual(["Solar"]);
    expect(names(all, { query: "three towns" })).toEqual(["Solar"]);
    expect(names(all, { query: "0xtide" })).toEqual(["Tide"]);
    expect(names(all, { query: " 0xABAB " })).toEqual(["Wind"]);
    expect(names(all, { query: "coal" })).toEqual([]);
  });

  it("keeps those that take deposits, or those that do not", () => {
    expect(names(all, { status: "open", sorting: { by: "top", descending: true } })).toEqual(["Tide", "Solar"]);
    expect(names(all, { status: "closed" })).toEqual(["Wind"]);
  });

  it("sorts both ways", () => {
    expect(names(all, { sorting: { by: "top", descending: true } })).toEqual(["Wind", "Tide", "Solar"]);
    expect(names(all, { sorting: { by: "top", descending: false } })).toEqual(["Solar", "Tide", "Wind"]);
  });

  // What comes straight from the chain has no date, only its place in the list.
  it("begins with the newest or with the oldest, whether there are dates or not", () => {
    const list = [campaign("Newest", { createdAt: "" }), campaign("Newer", { createdAt: "" }), campaign("Old")];

    expect(names(list, { sorting: { by: "recent", descending: true } })).toEqual(["Newest", "Newer", "Old"]);
    expect(names(list, { sorting: { by: "recent", descending: false } })).toEqual(["Old", "Newer", "Newest"]);
  });

  it("calls trending what has taken most in the chosen days", () => {
    const early = campaign("Early", { totalDeposited: 900, depositedWithin: { "7": 0, "30": 0, "90": 900 } });
    const now = campaign("Now", { totalDeposited: 100, depositedWithin: { "7": 100, "30": 100, "90": 100 } });

    expect(names([early, now], { days: "7" })).toEqual(["Now", "Early"]);
    expect(names([now, early], { days: "90" })).toEqual(["Early", "Now"]);
  });

  // After a quiet week everything is equal, and "Trending" would begin with whatever is empty and new.
  it("puts the largest first where nothing is trending", () => {
    expect(names(all)).toEqual(["Wind", "Tide", "Solar"]);
  });

  it("leaves the given list as it was", () => {
    names(all, { sorting: { by: "top", descending: true } });

    expect(all.map((c) => c.name)).toEqual(["Solar", "Wind", "Tide"]);
  });
});
