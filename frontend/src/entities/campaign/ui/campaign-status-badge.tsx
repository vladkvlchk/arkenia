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

/**
 * The campaign's status, and whether its pool is closed. "Open" would tell people they can still
 * deposit, so a closed pool shows only "Pool closed" in its place. A returning campaign shows both.
 */
export function CampaignStatusBadge({ status, poolClosed = false }: { status: CampaignStatus; poolClosed?: boolean }) {
  const { label, variant } = statusConfig[status];
  const showStatus = !(poolClosed && status === "open");
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      {showStatus && (
        <Badge variant={variant} dot>
          {label}
        </Badge>
      )}
      {poolClosed && (
        <Badge variant="neutral" dot>
          Pool closed
        </Badge>
      )}
    </span>
  );
}

/**
 * The same for the top of a photo: plain white pills, and only the dots are coloured. A closed pool
 * follows the same rule as the badge: never "Open", and a returning campaign shows both.
 */
export function CampaignStatusPill({ status, poolClosed = false }: { status: CampaignStatus; poolClosed?: boolean }) {
  const showStatus = !(poolClosed && status === "open");
  return (
    <span className="inline-flex items-center gap-1">
      {showStatus && <Pill {...statusConfig[status]} />}
      {poolClosed && <Pill label="Pool closed" dot={statusConfig.closed.dot} />}
    </span>
  );
}

function Pill({ label, dot }: { label: string; dot: string }) {
  return (
    <span className="inline-flex h-5 items-center gap-0.5 rounded-full bg-surface px-1.5 text-xs text-ink">
      <span aria-hidden className={`h-2 w-2 rounded-full ${dot}`} />
      {label}
    </span>
  );
}
