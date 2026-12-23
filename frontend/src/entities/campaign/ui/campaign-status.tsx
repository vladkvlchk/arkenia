import { cn } from "@/shared/lib/cn";
import type { Campaign } from "../types";

/**
 * Whether people can still put money in, which is what "open" means to them. A campaign that has already sent
 * a round to work and returned a profit stays open for the next one, until its creator closes the pool for good.
 */
export function isOpen({ status, poolClosed }: Pick<Campaign, "status" | "poolClosed">): boolean {
  return status !== "closed" && !poolClosed;
}

/** On top of a cover: a white pill, and only the dot is coloured. */
export function CampaignStatusPill({ campaign }: { campaign: Pick<Campaign, "status" | "poolClosed"> }) {
  const open = isOpen(campaign);
  return (
    <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-surface px-1.5 text-xs text-ink">
      <span aria-hidden className={cn("h-2 w-2 rounded-full", open ? "bg-success" : "bg-ink-faint")} />
      {open ? "Open" : "Closed"}
    </span>
  );
}

/** Beside the name on the page of a campaign. */
export function CampaignStatusLine({ campaign }: { campaign: Campaign }) {
  const open = isOpen(campaign);
  return (
    <span className="inline-flex items-center gap-[7px] text-meta text-ink">
      <span aria-hidden className={cn("h-[7px] w-[7px] rounded-full", open ? "bg-ink" : "ring-[1.25px] ring-inset ring-ink")} />
      {open ? "Open for deposits" : "Closed for deposits"}
    </span>
  );
}
