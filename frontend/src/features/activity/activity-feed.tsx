import { ArrowDownLeft, CornerDownLeft, ExternalLink, HandCoins, Layers, Lock, Undo2 } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { AddressChip, Card, CardHeader, CardTitle, EmptyState, TokenAmount } from "@/shared/ui";
import { fmtDateTime } from "@/shared/lib/format";
import { explorerTxUrl } from "@/shared/config";
import type { ActivityItem, ActivityType } from "@/entities/campaign";
import { Activity } from "lucide-react";

interface TypeConfig {
  icon: LucideIcon;
  label: (i: ActivityItem) => string;
  /** False for an event that moves no money, so the row shows no amount. */
  amount?: false;
}

/**
 * `cohortIndex` is optional, and two event shapes genuinely lack it — the
 * contract emits neither `FundsReturnedToAll` nor `Claimed` with a cohortId
 * (a claim settles every held cohort in one event). Interpolating it directly
 * printed a literal "#undefined" into the audit trail.
 */
const typeConfig: Record<ActivityType, TypeConfig> = {
  deposit: { icon: ArrowDownLeft, label: () => "Deposit to pool" },
  withdraw: { icon: Layers, label: (i) => `Cohort #${i.cohortIndex} minted` },
  return: {
    icon: CornerDownLeft,
    label: (i) =>
      i.cohortIndex === undefined ? "Return to all cohorts" : `Return to Cohort #${i.cohortIndex}`,
  },
  claim: {
    icon: HandCoins,
    label: (i) =>
      i.cohortIndex === undefined ? "Claim rewards" : `Claim from Cohort #${i.cohortIndex}`,
  },
  refund: { icon: Undo2, label: () => "Pool refund" },
  close: { icon: Lock, label: () => "Pool closed to new deposits", amount: false },
};

/**
 * Rows arrive from the indexer unvalidated, so `type` is only a compile-time
 * union. A value added on the backend before this table knows about it would
 * otherwise destructure undefined and take the whole route down with it —
 * losing the rest of a feed that is perfectly renderable.
 */
const unknownType: TypeConfig = { icon: Activity, label: (i) => i.type };

/** Chronological, verifiable event list — every row links to its transaction. */
export function ActivityFeed({ items }: { items: ActivityItem[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Activity</CardTitle>
        <span className="t-label">Onchain events</span>
      </CardHeader>
      {items.length === 0 ? (
        <EmptyState
          icon={Activity}
          title="No activity yet"
          description="Deposits, cohort mints, returns and claims will appear here as they land onchain."
        />
      ) : (
        <ul>
          {items.map((item) => {
            const { icon: Icon, label, amount } = typeConfig[item.type] ?? unknownType;
            return (
              <li
                key={item.id}
                className="flex items-center gap-3 border-b border-line px-5 py-3.5 last:border-0"
              >
                <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md border border-line bg-surface-2/70">
                  <Icon className="h-3.5 w-3.5 text-ink-muted" aria-hidden />
                </span>
                {/* On a phone the amount sits beside the label, so that the address and the date
                    have the whole width of the row below. */}
                <div className="grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 text-[13px]">
                  <div className="font-medium text-ink sm:truncate">{label(item)}</div>
                  {amount === false ? (
                    // Keeps the grid cell, so the address and the date stay on their own line.
                    <span aria-hidden className="sm:row-span-2" />
                  ) : (
                    <TokenAmount value={item.amount} className="self-start sm:row-span-2 sm:self-center" />
                  )}
                  <div className="col-span-2 mt-0.5 flex flex-wrap items-center gap-x-3 text-ink-subtle sm:col-span-1">
                    <AddressChip address={item.actor} variant="plain" explorer={false} />
                    <time dateTime={item.at} className="whitespace-nowrap">
                      {fmtDateTime(item.at)}
                    </time>
                  </div>
                </div>
                <a
                  href={explorerTxUrl(item.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="View transaction on explorer"
                  className="shrink-0 rounded-sm p-1 text-ink-faint transition-colors duration-150 hover:text-ink"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </Card>
  );
}
