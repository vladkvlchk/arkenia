import { Badge } from "@/shared/ui";
import type { CampaignStatus } from "../types";

const statusConfig: Record<
  CampaignStatus,
  { label: string; variant: "success" | "info" | "neutral"; dot: string }
> = {
  open: { label: "Open", variant: "success", dot: "bg-success" },
  returning: { label: "Returning", variant: "info", dot: "bg-info" },
  closed: { label: "Closed", variant: "neutral", dot: "bg-ink-faint" },
};

export function CampaignStatusBadge({ status }: { status: CampaignStatus }) {
  const { label, variant } = statusConfig[status];
  return (
    <Badge variant={variant} dot>
      {label}
    </Badge>
  );
}

/** The same status for the top of a photo: a plain white pill, and only the dot is coloured. */
export function CampaignStatusPill({ status }: { status: CampaignStatus }) {
  const { label, dot } = statusConfig[status];
  return (
    <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-surface px-1.5 text-xs text-ink">
      <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
