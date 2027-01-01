"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AddressChip,
  Button,
  EmptyState,
  NotLoaded,
  Page,
  PageHeader,
  Skeleton,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  useMore,
  type Sorting,
} from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { cn } from "@/shared/lib/cn";
import { fmtMoney, sumTokens, truncateAddress } from "@/shared/lib/format";
import type { Campaign } from "@/entities/campaign";
import { useCancelOrder } from "@/features/premarket/cancel-dialog";
import { useCancelled } from "@/features/premarket/use-cancelled";
import { useAccountPositions } from "@/lib/hooks/account";
import { useIsCreationPaused } from "@/lib/hooks/campaign";
import { useApiAccountActivity, useApiAccountOrders } from "@/lib/hooks/api";
import { useAllCampaigns } from "@/lib/hooks/campaign-data";
import { CampaignTable } from "@/widgets/campaign-list/campaign-table";
import { selectCampaigns, type CampaignSort } from "@/widgets/campaign-list/list-state";
import { ClaimBanner } from "./claim-banner";
import { HistoryTable } from "./history-table";
import { toHolding } from "./holding";
import { OrdersTable } from "./orders-table";
import { PositionsTable } from "./positions-table";

const TABS = ["positions", "orders", "history", "campaigns"] as const;

/** The most the server gives at once. */
const HISTORY_LIMIT = 200;

/** `address`: whose account it is. Without it, that of the connected wallet. */
export function ProfileScreen({ address }: { address?: `0x${string}` }) {
  const wallet = useWallet();

  if (!address && wallet.status === "disconnected") {
    return (
      <Page>
        <EmptyState
          title="Connect to see your account"
          description="Your deposits, shares, profit and history are here, in one place for all campaigns."
          action={<Button onClick={wallet.connect}>Connect wallet</Button>}
        />
      </Page>
    );
  }

  const account = address ?? wallet.address;
  return (
    <Page>
      {/* Which tab the address asks for is not known while the page is being built. */}
      <Suspense fallback={<Loading />}>
        {account ? (
          <Account key={account} account={account} isOwn={account.toLowerCase() === wallet.address?.toLowerCase()} />
        ) : (
          <Loading />
        )}
      </Suspense>
    </Page>
  );
}

function Account({ account, isOwn }: { account: `0x${string}`; isOwn: boolean }) {
  const asked = useSearchParams().get("tab");
  const [tab, setTab] = useState<string>(TABS.find((t) => t === asked) ?? TABS[0]);

  const { positions, earned, ...positionsQ } = useAccountPositions(account);
  const { data: known, ...ordersQ } = useApiAccountOrders(account);
  const { live: orders, onCancelled } = useCancelled(known);
  const { cancel, dialog } = useCancelOrder(onCancelled);
  const { data: history, ...historyQ } = useApiAccountActivity(account, HISTORY_LIMIT);
  const { campaigns, ...campaignsQ } = useAllCampaigns();

  const byAddress = new Map(campaigns.map((c) => [c.address.toLowerCase(), c]));
  const holdings = positions?.map((p) => toHolding(p, byAddress.get(p.campaignAddress.toLowerCase())));
  const own = campaigns.filter((c) => c.creator.address.toLowerCase() === account.toLowerCase());

  function campaignOf(address: string): Pick<Campaign, "address" | "name" | "coverUrl"> {
    const campaign = byAddress.get(address.toLowerCase());
    const name = holdings?.find((h) => h.address.toLowerCase() === address.toLowerCase())?.name;
    return campaign ?? { address: address as `0x${string}`, name: name ?? truncateAddress(address) };
  }

  /** The tab stands in the address: every row leads to a campaign, and the way back has to end where it began. */
  function choose(next: string) {
    setTab(next);
    window.history.replaceState(null, "", next === TABS[0] ? window.location.pathname : `?tab=${next}`);
  }

  const total = (of: "refundable" | "shares" | "claimable") => holdings && sumTokens(holdings.map((h) => h[of]));
  const figure = (value?: number) => (value === undefined ? <span className="text-ink-faint">—</span> : fmtMoney(value));
  const refundable = total("refundable");
  const atWork = total("shares");

  return (
    <>
      <PageHeader
        picture={<span aria-hidden className="h-14 w-14 shrink-0 rounded-full bg-pool sm:h-[77px] sm:w-[77px]" />}
        title={isOwn ? "Your account" : "Account"}
        stats={
          <>
            <Stat
              label="Total invested"
              value={figure(refundable === undefined || atWork === undefined ? undefined : sumTokens([refundable, atWork]))}
            />
            <Stat label="Refundable" value={figure(refundable)} />
            <Stat label="At work" value={figure(atWork)} />
            <Stat label="Claimable" value={figure(total("claimable"))} />
            {/* Not every server says how much has been claimed before. */}
            {(earned !== undefined || !holdings) && <Stat label="Profit earned" value={figure(earned)} />}
          </>
        }
      >
        <AddressChip address={account} className="-mb-1 text-meta" />
      </PageHeader>

      {isOwn && holdings && <ClaimBanner holdings={holdings} />}

      <Tabs value={tab} onValueChange={choose} className="mt-10 lg:mt-[47px]">
        <TabsList>
          <TabsTrigger value="positions">Positions</TabsTrigger>
          <TabsTrigger value="orders">Open orders</TabsTrigger>
          <TabsTrigger value="history">History</TabsTrigger>
          <TabsTrigger value="campaigns">{isOwn ? "My campaigns" : "Campaigns"}</TabsTrigger>
        </TabsList>

        <TabsContent value="positions" className="mt-6">
          <Rows rows={holdings} {...positionsQ} empty={<NoPositions isOwn={isOwn} />}>
            {(rows) => <PositionsTable holdings={rows} isOwn={isOwn} />}
          </Rows>
        </TabsContent>

        <TabsContent value="orders" className="mt-6">
          <Rows
            rows={orders}
            {...ordersQ}
            isLoading={ordersQ.isLoading || campaignsQ.isLoading}
            empty={
              <EmptyState
                title="No open orders"
                description={
                  isOwn
                    ? "An order that you place on a premarket waits here until it is filled or cancelled, until it expires, or until the creator pays its round."
                    : "This account has nothing on offer on any premarket."
                }
              />
            }
          >
            {(rows) => <OrdersTable orders={rows} campaignOf={campaignOf} onCancel={isOwn ? cancel : undefined} />}
          </Rows>
        </TabsContent>

        <TabsContent value="history" className="mt-6">
          <Rows
            rows={history}
            {...historyQ}
            isLoading={historyQ.isLoading || campaignsQ.isLoading}
            empty={
              <EmptyState
                title="No history yet"
                description="Deposits, refunds, claims and trades show here, each with a link to its transaction."
              />
            }
          >
            {(rows) => <HistoryTable items={rows} campaignOf={campaignOf} atLeast={rows.length === HISTORY_LIMIT} />}
          </Rows>
        </TabsContent>

        <TabsContent value="campaigns" className="mt-6">
          <Rows
            rows={campaignsQ.isLoading || campaignsQ.isError ? undefined : own}
            isLoading={campaignsQ.isLoading}
            refetch={campaignsQ.retry}
            empty={
              <EmptyState
                title="No campaigns yet"
                description={
                  isOwn
                    ? "A campaign that you create shows here, with what it has collected and returned."
                    : "This account has not created a campaign."
                }
                action={isOwn && <NewCampaign />}
              />
            }
          >
            {(rows) => (
              <>
                {isOwn && <NewCampaign className="mb-2" />}
                <Created campaigns={rows} action={isOwn ? "Manage" : "Details"} />
              </>
            )}
          </Rows>
        </TabsContent>
      </Tabs>
      {dialog}
    </>
  );
}

function Created({ campaigns, action }: { campaigns: Campaign[]; action: string }) {
  const [sorting, setSorting] = useState<Sorting<CampaignSort>>({ by: "recent", descending: true });
  const { shown, more } = useMore(selectCampaigns(campaigns, { query: "", status: "all", days: "7", sorting }), 10);
  return (
    <CampaignTable
      short
      campaigns={shown}
      sorting={sorting}
      onSortingChange={setSorting}
      action={action}
      footer={more}
    />
  );
}

function NewCampaign({ className }: { className?: string }) {
  if (useIsCreationPaused()) return null;
  return (
    <Button variant="outline" asChild className={cn("h-9", className)}>
      <Link href="/create">
        <span aria-hidden className="-mr-1">
          +
        </span>
        New campaign
      </Link>
    </Button>
  );
}

function NoPositions({ isOwn }: { isOwn: boolean }) {
  return (
    <EmptyState
      title="No positions yet"
      description={
        isOwn
          ? "Put money into a campaign, and it shows here with its shares and its profit."
          : "This account has no money in any campaign."
      }
      action={
        isOwn && (
          <Button asChild>
            <Link href="/campaigns">Browse campaigns</Link>
          </Button>
        )
      }
    />
  );
}

interface RowsProps<Row> {
  /** Undefined as long as nobody has given them. */
  rows?: Row[];
  isLoading: boolean;
  refetch: () => Promise<unknown>;
  /** In place of no rows at all. */
  empty: React.ReactNode;
  children: (rows: Row[]) => React.ReactNode;
}

function Rows<Row>({ rows, isLoading, refetch, empty, children }: RowsProps<Row>) {
  if (isLoading || !rows) return <NotLoaded isLoading={isLoading} onRetry={refetch} className="h-[280px]" />;
  return rows.length === 0 ? empty : children(rows);
}

function Loading() {
  return (
    <div role="status" aria-label="Loading account">
      <div className="flex items-center gap-4 sm:gap-7">
        <Skeleton className="h-14 w-14 rounded-full sm:h-[77px] sm:w-[77px]" />
        <Skeleton className="h-12 w-56" />
      </div>
      <Skeleton className="mt-24 h-[280px] rounded-xl" />
    </div>
  );
}
