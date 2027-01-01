"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { formatUnits } from "viem";
import {
  Button,
  LoadError,
  NotLoaded,
  Page,
  Section,
  Skeleton,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { API_ENABLED } from "@/shared/config";
import { sumTokens } from "@/shared/lib/format";
import { CampaignLinks } from "@/entities/campaign";
import { useRefundable } from "@/lib/hooks/campaign";
import { useCampaignView, useCohortsView } from "@/lib/hooks/campaign-data";
import { useApiCampaignActivity } from "@/lib/hooks/api";
import { useUpdates } from "@/lib/hooks/updates";
import { ActivityTable } from "@/features/activity/activity-table";
import { ManagePanel } from "@/features/creator/manage-panel";
import { DetailsStatus } from "@/features/details/details-status";
import { EditDetailsDialog } from "@/features/details/edit-details-dialog";
import { InvestPanel } from "@/features/investor/invest-panel";
import { PositionCard } from "@/features/investor/position-card";
import { RoundsTable } from "@/features/investor/rounds-table";
import { MoneyFlow } from "@/features/money-flow/money-flow";
import { SellTicket } from "@/features/premarket/sell-ticket";
import { Updates } from "@/features/updates/updates";
import { UpdatesTab } from "@/features/updates/updates-tab";
import { CampaignCommunity } from "@/widgets/campaign-community/campaign-community";
import { CampaignHeader, CampaignNotFound } from "@/widgets/campaign-header/campaign-header";

/** The most the server gives at once. */
const ACTIVITY_LIMIT = 200;

/** Between the tabs. All five have to fit on a phone of 360 pixels: nobody looks for one that is out of sight. */
const TABS_GAP = "gap-2.5 min-[390px]:gap-4 sm:gap-7";

export default function CampaignPage() {
  const params = useParams();
  const address = (params.address as string).toLowerCase() as `0x${string}`;

  const wallet = useWallet();
  const { campaign, isLoading, isError, retry, stored, isUnnamed } = useCampaignView(address);
  const [editing, setEditing] = useState(false);
  const roundCount = campaign?.cohortCount ?? 0;
  const { cohorts: rounds, accrued, ...roundsQ } = useCohortsView(address, wallet.address, BigInt(roundCount));
  const inPool = useRefundable(address, wallet.address);
  const { data: activity, ...activityQ } = useApiCampaignActivity(address, ACTIVITY_LIMIT);
  const updates = useUpdates(address);

  if (!campaign) {
    return (
      <Page>
        {isLoading ? <Loading /> : isError ? <LoadError onRetry={retry} /> : <CampaignNotFound address={address} />}
      </Page>
    );
  }

  const { name, description, links } = campaign;
  const hasLinks = !!links && Object.keys(links).length > 0;
  const refundable = inPool === undefined ? undefined : Number(formatUnits(inPool, 6));
  const isCreator = wallet.address?.toLowerCase() === campaign.creator.address.toLowerCase();
  const hasPosition = !!refundable || accrued > 0 || !!rounds?.some((r) => r.yourShares);
  /** What the viewer has in the rounds. Without a wallet there is nothing to know. */
  const isPositionKnown = rounds && (!wallet.address || rounds.every((r) => r.yourShares !== undefined));
  // The server keeps the sum. Without it, the rounds themselves say what each of them got.
  const returned = campaign.totalReturned ?? (rounds && sumTokens(rounds.map((r) => r.returned)));

  /** In place of what is made of the rounds. */
  const noRounds = (
    <NotLoaded isLoading={!roundsQ.isError} onRetry={roundsQ.refetch} className="h-[280px]" />
  );
  const table = (step: number) => (
    <Section title="Funding rounds">
      {rounds ? (
        <RoundsTable
          address={address}
          campaignName={name}
          rounds={rounds}
          accrued={accrued}
          activity={activity ?? []}
          step={step}
        />
      ) : (
        noRounds
      )}
    </Section>
  );
  const events = (step: number) =>
    activity ? (
      <ActivityTable items={activity} step={step} atLeast={activity.length === ACTIVITY_LIMIT} />
    ) : (
      <Section title="Activity">
        <NotLoaded isLoading={activityQ.isLoading} onRetry={activityQ.refetch} className="h-[280px]" />
      </Section>
    );

  return (
    <Page>
      <CampaignHeader campaign={{ ...campaign, totalReturned: returned }} />
      <DetailsStatus
        campaign={campaign}
        stored={stored}
        isCreator={isCreator}
        isUnnamed={isUnnamed}
        onEdit={() => setEditing(true)}
      />
      <EditDetailsDialog campaign={campaign} stored={stored} open={editing} onOpenChange={setEditing} />

      <div className="mt-10 grid grid-cols-1 items-start gap-y-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-12">
        <Tabs defaultValue="overview" className="min-w-0 lg:pt-1.5">
          {/* The premarket has a page of its own, so its name is a link beside the tabs, in the same row. */}
          <div
            className={cn(
              "flex overflow-x-auto shadow-[inset_0_-1px_0_hsl(var(--line))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
              TABS_GAP
            )}
          >
            <TabsList className={cn("overflow-visible shadow-none", TABS_GAP)}>
              <TabsTrigger value="overview">Overview</TabsTrigger>
              <TabsTrigger value="rounds">Rounds</TabsTrigger>
              <TabsTrigger value="activity">Activity</TabsTrigger>
            </TabsList>
            <Link
              href={`/campaign/${address}/premarket`}
              className="shrink-0 pb-3.5 text-sm leading-[22px] text-ink-subtle sm:text-tab transition-colors duration-150 hover:text-ink focus-visible:-outline-offset-2"
            >
              Premarket
            </Link>
            {API_ENABLED && <UpdatesTab updates={updates} isCreator={isCreator} />}
          </div>

          <TabsContent value="overview" className="mt-10 space-y-14 lg:mt-14">
            {(description || hasLinks) && (
              <Section title="About">
                {description && (
                  <p className="mb-5 text-base leading-[24.8px] text-ink-muted [overflow-wrap:anywhere] last:mb-0">
                    {description}
                  </p>
                )}
                {hasLinks && <CampaignLinks links={links} />}
              </Section>
            )}
            {rounds ? (
              <MoneyFlow cohorts={rounds} refundable={campaign.poolBalance} />
            ) : (
              !roundsQ.isError && <Skeleton className="h-[445px]" />
            )}
            {table(3)}
            {events(6)}
            {API_ENABLED && <CampaignCommunity key={address} campaign={campaign} />}
          </TabsContent>
          <TabsContent value="rounds" className="mt-10 lg:mt-14">
            {table(10)}
          </TabsContent>
          <TabsContent value="activity" className="mt-10 lg:mt-14">
            {events(20)}
          </TabsContent>
          <TabsContent value="updates" className="mt-10 lg:mt-14">
            <Updates key={address} campaign={campaign} updates={updates} isCreator={isCreator} />
          </TabsContent>
        </Tabs>

        {/* On a phone it comes first: this is what people open the page for once they know it. */}
        <aside className="grid gap-7 max-lg:order-first">
          {isCreator && (
            <ManagePanel
              campaign={campaign}
              edit={
                API_ENABLED && (
                  <Button variant="plain" onClick={() => setEditing(true)}>
                    Edit campaign
                  </Button>
                )
              }
            />
          )}
          <div className="grid gap-4">
            <InvestPanel
              address={address}
              campaignName={name}
              refundable={refundable}
              closed={campaign.poolClosed}
              sell={isPositionKnown ? <SellTicket campaign={address} rounds={rounds} /> : noRounds}
            />
            {(!isCreator || hasPosition) && (
              <PositionCard
                address={address}
                campaignName={name}
                refundable={refundable}
                rounds={rounds}
                accrued={accrued}
              />
            )}
          </div>
        </aside>
      </div>
    </Page>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading campaign">
      <Skeleton className="h-5 w-16" />
      <div className="mt-10 flex items-center gap-7">
        <Skeleton className="h-14 w-14 sm:h-[77px] sm:w-[77px]" />
        <Skeleton className="h-12 w-64" />
      </div>
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <Skeleton className="h-[480px]" />
        <Skeleton className="h-[270px] max-lg:order-first" />
      </div>
    </div>
  );
}
