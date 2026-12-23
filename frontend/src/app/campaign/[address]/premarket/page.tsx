"use client";

import { useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import {
  Breadcrumbs,
  Button,
  EmptyState,
  Figure,
  LoadError,
  NotLoaded,
  Page,
  PageHeader,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Skeleton,
  Stat,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtMoney, fmtPrice } from "@/shared/lib/format";
import { CampaignMonogram } from "@/entities/campaign";
import type { OrderSide } from "@/entities/market";
import { OpenOrders } from "@/features/premarket/open-orders";
import { OrderBook } from "@/features/premarket/order-book";
import { OrderTicket } from "@/features/premarket/order-ticket";
import { RecentTrades } from "@/features/premarket/recent-trades";
import { RestingOrders } from "@/features/premarket/resting-orders";
import { useTakeOrder } from "@/features/premarket/take-order";
import { useLiveOrders } from "@/features/premarket/use-live-orders";
import { useRound } from "@/features/premarket/use-round";
import { CampaignNotFound } from "@/widgets/campaign-header/campaign-header";
import { useCampaignView, useCohortsView } from "@/lib/hooks/campaign-data";

export default function PremarketPage() {
  const params = useParams();
  const address = (params.address as string).toLowerCase() as `0x${string}`;
  const wallet = useWallet();

  const { campaign, isLoading, isError, retry } = useCampaignView(address);
  const currentRound = campaign?.cohortCount ?? 0;
  const { cohorts: rounds, ...roundsQ } = useCohortsView(address, wallet.address, BigInt(currentRound));
  const [index = 0, choose] = useRound(currentRound || undefined);
  const round = rounds?.find((r) => r.index === index);

  const { market, onCancelled, onTaken, ...marketQ } = useLiveOrders(address, index);
  const { take, dialog } = useTakeOrder({ campaign: address, yourShares: round?.yourShares, onTaken });
  const [side, setSide] = useState<OrderSide>("bid");
  const [pick, setPick] = useState<{ price: number }>();

  if (!campaign) {
    return (
      <Page>
        {isLoading ? <Loading /> : isError ? <LoadError onRetry={retry} /> : <CampaignNotFound address={address} />}
      </Page>
    );
  }

  const { name, coverUrl } = campaign;
  const isMine = (maker: string) => maker.toLowerCase() === wallet.address?.toLowerCase();
  const unknown = <Figure zero>—</Figure>;
  const price = (value?: number) => (value === undefined ? unknown : fmtPrice(value));

  return (
    <Page>
      <div className="mb-8 sm:mb-10">
        <Breadcrumbs
          path={[
            { label: "Campaigns", href: "/campaigns" },
            { label: name, href: `/campaign/${address}` },
          ]}
          current="Premarket"
        />
      </div>
      <PageHeader
        picture={<CampaignMonogram name={name} coverUrl={coverUrl} size="lg" />}
        title={name}
        titleEnd={
          currentRound > 0 && (
            <Select value={String(index)} onValueChange={(v) => choose(Number(v))}>
              <SelectTrigger aria-label="Round">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {Array.from({ length: currentRound }, (_, i) => currentRound - i).map((i) => (
                  <SelectItem key={i} value={String(i)}>
                    Round {i}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )
        }
        stats={
          currentRound > 0 && (
            <>
              <Stat label="Last price" value={price(market?.lastPrice)} />
              <Stat label="Best bid" value={price(market?.book.bids[0]?.price)} />
              <Stat label="Best ask" value={price(market?.book.asks[0]?.price)} />
              <Stat label="Your shares" value={round && wallet.address ? fmtMoney(round.yourShares) : unknown} />
            </>
          )
        }
      >
        Trade round shares with other investors before returns arrive
      </PageHeader>

      {currentRound === 0 ? (
        <EmptyState
          className="mt-10"
          title="No shares to trade yet"
          description="Investors get shares when the creator sends money from the pool to work. From then on they can trade them here."
          action={
            <Button asChild>
              <Link href={`/campaign/${address}`}>Back to the campaign</Link>
            </Button>
          }
        />
      ) : (
        <div className="mt-10 grid grid-cols-1 items-start gap-y-14 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-x-12">
          {market ? (
            <div className="min-w-0 space-y-14">
              <Section title="Order book">
                <OrderBook book={market.book} onPickPrice={(price) => setPick({ price })} />
              </Section>
              <Section title="Resting orders">
                <RestingOrders orders={market.orders.filter((o) => !isMine(o.maker))} onTake={take} />
              </Section>
              <Section title="Your open orders">
                <OpenOrders orders={market.orders.filter((o) => isMine(o.maker))} onCancelled={onCancelled} />
              </Section>
              <Section title="Recent trades">
                <RecentTrades trades={market.trades} />
              </Section>
            </div>
          ) : (
            <NotLoaded isLoading={marketQ.isLoading} onRetry={marketQ.refetch} className="h-[480px]" />
          )}

          <Section title="Place order" className="max-lg:order-first lg:sticky lg:top-6">
            <Tabs value={side} onValueChange={(v) => setSide(v as OrderSide)}>
              <TabsList variant="segmented" className="flex">
                <TabsTrigger value="bid" className="flex-1">
                  Buy
                </TabsTrigger>
                <TabsTrigger value="ask" className="flex-1">
                  Sell
                </TabsTrigger>
              </TabsList>
              {/* One form for both: what was typed stays when the side changes. */}
              <TabsContent value={side} className="mt-4">
                {rounds && round ? (
                  <OrderTicket
                    campaign={address}
                    side={side}
                    round={round}
                    rounds={rounds}
                    orders={market?.orders ?? []}
                    pick={pick}
                    onTake={take}
                  />
                ) : (
                  <NotLoaded isLoading={!roundsQ.isError} onRetry={() => void roundsQ.refetch()} className="h-[350px]" />
                )}
              </TabsContent>
            </Tabs>
          </Section>
        </div>
      )}
      {dialog}
    </Page>
  );
}

function Loading() {
  return (
    <div role="status" aria-label="Loading premarket">
      <Skeleton className="h-5 w-64" />
      <div className="mt-10 flex items-center gap-7">
        <Skeleton className="h-14 w-14 sm:h-[77px] sm:w-[77px]" />
        <Skeleton className="h-12 w-64" />
      </div>
      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-12">
        <Skeleton className="h-[280px]" />
        <Skeleton className="h-[480px] max-lg:order-first" />
      </div>
    </div>
  );
}
