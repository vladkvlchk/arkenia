"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/cn";
import { Button, Container } from "@/shared/ui";
import { CampaignTeaser, isOpen } from "@/entities/campaign";
import { useIsCreationPaused } from "@/lib/hooks/campaign";
import { useAllCampaigns } from "@/lib/hooks/campaign-data";
import { selectCampaigns } from "../campaign-list/list-state";
import { HEADING } from "./heading";

const GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:gap-[62px]";

/** In the order in which the page of campaigns begins: those that people put money into, and not those that are new. */
const TRENDING = { query: "", sorting: { by: "trending", descending: true }, days: "7" } as const;

/**
 * Real campaigns, from the indexer or straight from the chain. Only open ones, or any if none is open. A new
 * deployment has no campaigns at all, and says so.
 */
export function OpenCampaigns() {
  return (
    <section>
      <Container className="py-16 lg:pb-32 lg:pt-[122px]">
        <div className="mb-9 flex items-baseline justify-between gap-4 lg:mb-14">
          <h2 className={HEADING}>Open campaigns</h2>
          <Link
            href="/campaigns"
            className="shrink-0 text-[15px] text-ink-muted transition-colors duration-150 hover:text-ink hover:underline hover:underline-offset-4"
          >
            View all<span className="max-sm:sr-only"> campaigns</span>
          </Link>
        </div>
        <Campaigns />
      </Container>
    </section>
  );
}

function Campaigns() {
  const { campaigns, isLoading } = useAllCampaigns();
  const isPaused = useIsCreationPaused();
  const status = campaigns.some(isOpen) ? "open" : "all";
  const shown = selectCampaigns(campaigns, { ...TRENDING, status }).slice(0, 3);

  if (isLoading && campaigns.length === 0) {
    return (
      <div className={GRID}>
        {[0, 1, 2].map((i) => (
          <div key={i} className="h-[398px] animate-pulse rounded-[14px] border border-line bg-surface/60" />
        ))}
      </div>
    );
  }

  if (shown.length === 0) {
    return (
      <div className="rounded-[14px] border border-dashed border-line-strong p-10 text-center">
        <p className="text-sm text-ink-muted">
          No open campaigns yet. {isPaused ? "New ones are paused right now." : "Be the first to start one."}
        </p>
        {!isPaused && (
          <Button className="mt-4" size="sm" asChild>
            <Link href="/create">Create campaign</Link>
          </Button>
        )}
      </div>
    );
  }

  return (
    // Two in a row leave a hole beside the third, so a tablet shows two.
    <div className={cn(GRID, "sm:max-lg:[&>:nth-child(3)]:hidden")}>
      {shown.map((c) => (
        <CampaignTeaser key={c.address} campaign={c} />
      ))}
    </div>
  );
}
