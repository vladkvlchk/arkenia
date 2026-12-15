import { Badge } from "@/shared/ui";
import type { CampaignStatus } from "../types";

const statusConfig: Record<CampaignStatus, { label: string; variant: "success" | "info" | "neutral" }> = {
  open: { label: "Open", variant: "success" },
  returning: { label: "Returning", variant: "info" },
  closed: { label: "Closed", variant: "neutral" },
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
