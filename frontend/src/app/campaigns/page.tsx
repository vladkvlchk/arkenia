"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  Button,
  LoadError,
  MoreRows,
  Page,
  PageTitle,
  SearchField,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/shared/ui";
import { ChevronDown } from "@/shared/ui/icons";
import { fmtCount } from "@/shared/lib/format";
import { useAllCampaigns } from "@/lib/hooks/campaign-data";
import { CAMPAIGN_GRID, CampaignGrid } from "@/widgets/campaign-list/campaign-grid";
import { CampaignTable } from "@/widgets/campaign-list/campaign-table";
import {
  listStateToSearch,
  readListState,
  selectCampaigns,
  type CampaignView,
  type ListState,
  type StatusFilter,
  type TrendDays,
} from "@/widgets/campaign-list/list-state";
import { NoCampaigns } from "@/widgets/campaign-list/no-campaigns";
import { ViewSwitch } from "@/widgets/campaign-list/view-switch";

/** How many campaigns are shown at first, and how many more each time. */
const STEP: Record<CampaignView, number> = { cards: 12, table: 20 };

/** Where the browser remembers how somebody likes the list. The address outranks it. */
const VIEW_KEY = "arkenia:campaigns:view";

export default function CampaignsPage() {
  // What the address asks for is not known while the page is being built, and the frame of it is.
  return (
    <Suspense
      fallback={
        <Page>
          <PageTitle className="sm:-translate-y-[3px]">Campaigns</PageTitle>
          <Loading view="cards" />
        </Page>
      }
    >
      <Campaigns />
    </Suspense>
  );
}

function Campaigns() {
  const params = useSearchParams();
  const [state, setState] = useState(() => readListState(params));
  const { query, status, days, view, page } = state;
  const { campaigns, isLoading, isError, retry } = useAllCampaigns();

  useEffect(() => {
    const saved = window.localStorage.getItem(VIEW_KEY);
    if (!params.has("view") && (saved === "cards" || saved === "table")) setState((s) => ({ ...s, view: saved }));
    // Only what the page starts with: later the choice is made on the page itself.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  /** Any other choice starts the list from its beginning. */
  function change(next: Partial<ListState>) {
    const changed = { ...state, page: 1, ...next };
    const search = listStateToSearch(changed);
    setState(changed);
    window.history.replaceState(null, "", search ? `?${search}` : window.location.pathname);
  }

  // The chain does not say when money came in, and a server that is not up to date does not either.
  const hasTrends = campaigns.length === 0 || campaigns.some((c) => c.depositedWithin);
  const sorting =
    state.sorting.by === "trending" && !hasTrends ? { by: "recent" as const, descending: true } : state.sorting;

  const found = selectCampaigns(campaigns, { query, status, sorting, days });
  const shown = found.slice(0, page * STEP[view]);
  const more = () => change({ page: page + 1 });
  const isFiltered = query.trim() !== "" || status !== "all";

  return (
    <Page>
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div className="flex items-center gap-4">
          <PageTitle className="sm:-translate-y-[3px]">Campaigns</PageTitle>
          <p role="status" className="text-base text-ink-subtle">
            {!isLoading && !isError && fmtCount(found.length, "campaign")}
          </p>
        </div>
        <SearchField
          value={query}
          onChange={(query) => change({ query })}
          hotkey="/"
          placeholder="Search campaigns..."
          aria-label="Search campaigns"
          className="w-full sm:w-64"
        />
      </div>

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <Tabs
          // Sorted by a column of the table, it is in none of these orders.
          value={sorting.descending ? sorting.by : ""}
          onValueChange={(by) => change({ sorting: { by: by as typeof sorting.by, descending: true } })}
        >
          <TabsList variant="segmented" aria-label="Order">
            {hasTrends && <TabsTrigger value="trending">Trending</TabsTrigger>}
            <TabsTrigger value="top">Top</TabsTrigger>
            <TabsTrigger value="recent">Recent</TabsTrigger>
          </TabsList>
        </Tabs>
        <div className="flex gap-3 max-sm:w-full">
          <Select value={status} onValueChange={(v) => change({ status: v as StatusFilter })}>
            <SelectTrigger aria-label="Status">
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              <SelectItem value="all">All</SelectItem>
              <SelectItem value="open">Open</SelectItem>
              <SelectItem value="closed">Closed</SelectItem>
            </SelectContent>
          </Select>
          {sorting.by === "trending" && (
            <Select value={days} onValueChange={(v) => change({ days: v as TrendDays })}>
              <SelectTrigger aria-label="Trending over">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="7">7d</SelectItem>
                <SelectItem value="30">30d</SelectItem>
                <SelectItem value="90">90d</SelectItem>
              </SelectContent>
            </Select>
          )}
          <div className="max-sm:ml-auto">
            <ViewSwitch
              value={view}
              onChange={(view) => {
                change({ view });
                window.localStorage.setItem(VIEW_KEY, view);
              }}
            />
          </div>
        </div>
      </div>

      <div className="mt-6">
        {isLoading ? (
          <Loading view={view} />
        ) : isError ? (
          <LoadError onRetry={retry} />
        ) : found.length === 0 ? (
          <NoCampaigns onClear={isFiltered ? () => change({ query: "", status: "all" }) : undefined} />
        ) : view === "table" ? (
          <CampaignTable
            campaigns={shown}
            sorting={sorting}
            onSortingChange={(sorting) => change({ sorting })}
            action="Details"
            footer={<MoreRows shown={shown.length} total={found.length} onMore={more} />}
          />
        ) : (
          <>
            <CampaignGrid campaigns={shown} />
            {shown.length < found.length && (
              <Button variant="secondary" onClick={more} className="mx-auto mt-6 flex">
                Show more
                <ChevronDown />
              </Button>
            )}
          </>
        )}
      </div>
    </Page>
  );
}

function Loading({ view }: { view: CampaignView }) {
  return (
    <div role="status" aria-label="Loading campaigns">
      {view === "table" ? (
        <Skeleton className="h-[540px] rounded-xl" />
      ) : (
        <div className={CAMPAIGN_GRID}>
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-[396px] rounded-[14px]" />
          ))}
        </div>
      )}
    </div>
  );
}
