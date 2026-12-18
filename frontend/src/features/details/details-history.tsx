"use client";

import { History } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/shared/ui";
import { fmtDate, fmtDateTimeYear } from "@/shared/lib/format";
import type { DetailsChangeDto, DetailsField } from "@/lib/api/client";
import { useApiDetailsHistory } from "@/lib/hooks/api";

/**
 * Says that a campaign's details are not the ones it started with, and shows what they were. People
 * put money in because of these words, so a change must not go unnoticed.
 */
export function DetailsHistory({ address }: { address: `0x${string}` }) {
  const { data } = useApiDetailsHistory(address);
  // A version may change nothing that can be seen, such as the same text signed twice.
  const changes = data?.history.filter((c) => c.changed.length > 0) ?? [];
  const latest = changes[0];
  if (!data || !latest?.before) return null; // nothing published, or never changed since

  return (
    <Dialog>
      <DialogTrigger className="flex items-center gap-1.5 rounded-sm underline decoration-line-strong underline-offset-2 transition-colors duration-150 hover:text-ink">
        <History className="h-3.5 w-3.5 shrink-0" aria-hidden />
        Edited {fmtDate(latest.savedAt)}
      </DialogTrigger>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Details history</DialogTitle>
          <DialogDescription>
            Every name, description and cover this campaign has had. The creator signed each change.
          </DialogDescription>
        </DialogHeader>
        <ol className="divide-y divide-line">
          {changes.map((change) => (
            <Entry key={change.id} change={change} />
          ))}
        </ol>
        {!data.complete && (
          <p className="border-t border-line px-5 py-4 text-[13px] text-ink-muted">Older changes are not shown.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LABEL: Record<DetailsField, string> = { name: "Name", description: "Description", cover: "Cover" };

function Entry({ change }: { change: DetailsChangeDto }) {
  const { before, after, changed, savedAt } = change;
  return (
    <li className="space-y-3 px-5 py-4">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="text-[13px] font-medium text-ink">
          {before ? `${sentence(changed)} changed` : "Details published"}
        </h3>
        <time dateTime={savedAt} className="text-xs text-ink-subtle">
          {fmtDateTimeYear(savedAt)}
        </time>
      </div>
      {changed.map((field) => (
        <div key={field} className="text-[13px] leading-5">
          {/* With one change, the heading already says what it is about. */}
          {before && changed.length > 1 && <h4 className="mb-1 text-ink-muted">{LABEL[field]}</h4>}
          <dl className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 [overflow-wrap:anywhere]">
            {before && (
              <>
                <dt className="text-ink-subtle">Before</dt>
                <dd className="text-ink-muted">
                  <Value field={field} details={before} alt="Cover before" />
                </dd>
              </>
            )}
            <dt className="text-ink-subtle">{before ? "After" : LABEL[field]}</dt>
            <dd className="text-ink">
              <Value field={field} details={after} alt={before ? "Cover after" : "Cover"} />
            </dd>
          </dl>
        </div>
      ))}
    </li>
  );
}

interface ValueProps {
  field: DetailsField;
  details: DetailsChangeDto["after"];
  alt: string;
}

function Value({ field, details, alt }: ValueProps) {
  if (field !== "cover") return <>{details[field] || "None"}</>;
  if (!details.coverUrl) return <>None</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={details.coverUrl} alt={alt} className="h-16 w-48 max-w-full rounded-md border border-line object-cover" />
  );
}

/** ["name", "description", "cover"] → "Name, description and cover" */
function sentence(fields: DetailsField[]): string {
  const last = fields[fields.length - 1];
  const rest = fields.slice(0, -1);
  const text = rest.length > 0 ? `${rest.join(", ")} and ${last}` : last;
  return text[0].toUpperCase() + text.slice(1);
}
