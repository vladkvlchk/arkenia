import { isOpen, type Campaign } from "@/entities/campaign";
import type { Sorting } from "@/shared/ui";

/** What campaigns can be sorted by. The first two have a name of their own above the list, like "recent". */
const VALUE = {
  trending: (c: Campaign, days: TrendDays) => c.depositedWithin?.[days] ?? 0,
  top: (c: Campaign) => c.totalDeposited,
  sent: (c: Campaign) => c.totalWithdrawn,
  returned: (c: Campaign) => c.totalReturned ?? 0,
  investors: (c: Campaign) => c.believers ?? 0,
  open: (c: Campaign) => Number(isOpen(c)),
};

export type CampaignSort = keyof typeof VALUE | "recent";
const SORTS = [...Object.keys(VALUE), "recent"] as CampaignSort[];

/** By whether they take deposits. */
export type StatusFilter = "all" | "open" | "closed";

/** The days whose deposits make a campaign trending. */
export type TrendDays = "7" | "30" | "90";

export type CampaignView = "cards" | "table";

/** Everything somebody can choose on the page of campaigns. It stands in the address, so that it can be shared. */
export interface ListState {
  query: string;
  status: StatusFilter;
  sorting: Sorting<CampaignSort>;
  days: TrendDays;
  view: CampaignView;
  /** How many times the list has been made longer, plus one. */
  page: number;
}

const DEFAULTS: ListState = {
  query: "",
  status: "all",
  sorting: { by: "trending", descending: true },
  days: "7",
  view: "cards",
  page: 1,
};

function oneOf<T extends string>(options: readonly T[], value: string | null, otherwise: T): T {
  return options.find((o) => o === value) ?? otherwise;
}

/** Whatever the address says that makes no sense is left out. */
export function readListState(params: URLSearchParams): ListState {
  return {
    query: params.get("q") ?? DEFAULTS.query,
    status: oneOf(["all", "open", "closed"], params.get("status"), DEFAULTS.status),
    sorting: {
      by: oneOf(SORTS, params.get("sort"), DEFAULTS.sorting.by),
      descending: params.get("order") !== "asc",
    },
    days: oneOf(["7", "30", "90"], params.get("days"), DEFAULTS.days),
    view: oneOf(["cards", "table"], params.get("view"), DEFAULTS.view),
    page: Math.max(1, Math.floor(Number(params.get("page"))) || 1),
  };
}

/** The part of the address after "?". What is as usual is left out, so the plain page has a plain address. */
export function listStateToSearch({ query, status, sorting, days, view, page }: ListState): string {
  const params = new URLSearchParams();
  if (query) params.set("q", query);
  if (status !== DEFAULTS.status) params.set("status", status);
  if (sorting.by !== DEFAULTS.sorting.by) params.set("sort", sorting.by);
  if (!sorting.descending) params.set("order", "asc");
  if (days !== DEFAULTS.days) params.set("days", days);
  if (view !== DEFAULTS.view) params.set("view", view);
  if (page > 1) params.set("page", String(page));
  return params.toString();
}

/** The campaigns somebody asked for, in the order they asked for. The given ones begin with the newest. */
export function selectCampaigns(
  campaigns: Campaign[],
  { query, status, sorting, days }: Pick<ListState, "query" | "status" | "sorting" | "days">
): Campaign[] {
  const words = query.trim().toLowerCase();
  const found = campaigns.filter(
    (c) =>
      (status === "all" || isOpen(c) === (status === "open")) &&
      [c.name, c.description, c.address, c.creator.address, c.creator.label].some((text) =>
        text?.toLowerCase().includes(words)
      )
  );
  // Not by date: those that come straight from the chain have none.
  if (sorting.by === "recent") return sorting.descending ? found : found.reverse();

  const value = VALUE[sorting.by];
  const sign = sorting.descending ? -1 : 1;
  // When nobody has deposited anywhere for days, the largest campaigns come first, not the emptiest.
  if (sorting.by === "trending") found.sort((a, b) => b.totalDeposited - a.totalDeposited);
  return found.sort((a, b) => sign * (value(a, days) - value(b, days)));
}
