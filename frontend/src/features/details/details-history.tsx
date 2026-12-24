"use client";

import { Dialog, DialogContent, DialogTrigger } from "@/shared/ui";
import { fmtDate, fmtDateTimeYear } from "@/shared/lib/format";
import { LINK_LABEL, shortLink } from "@/entities/campaign";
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
      <DialogTrigger className="underline decoration-line-strong underline-offset-[3px] transition-colors duration-150 hover:text-ink">
        Edited {fmtDate(latest.savedAt)}
      </DialogTrigger>
      <DialogContent
        title="Details history"
        description="Every name, description, link and cover this campaign has had. The creator signed each change."
      >
        <ol className="divide-y divide-line">
          {changes.map((change) => (
            <Entry key={change.id} change={change} />
          ))}
        </ol>
        {!data.complete && (
          <p className="border-t border-line pt-5 text-sm text-ink-subtle">Older changes are not shown.</p>
        )}
      </DialogContent>
    </Dialog>
  );
}

const LABEL: Record<DetailsField, string> = {
  name: "Name",
  description: "Description",
  ...LINK_LABEL,
  cover: "Cover",
};
/** The ones that keep their capital inside a sentence. */
const PROPER: DetailsField[] = ["x", "discord"];

function Entry({ change }: { change: DetailsChangeDto }) {
  const { before, after, changed, savedAt } = change;
  return (
    <li className="space-y-3 py-5 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4">
        <h3 className="font-sans text-base text-ink">
          {before ? `${sentence(changed)} changed` : "Details published"}
        </h3>
        <time dateTime={savedAt} className="text-xs text-ink-subtle">
          {fmtDateTimeYear(savedAt)}
        </time>
      </div>
      {changed.map((field) => (
        <div key={field} className="text-sm leading-5">
          {/* With one change, the heading already says what it is about. */}
          {before && changed.length > 1 && <h4 className="mb-1 font-sans text-sm text-ink">{LABEL[field]}</h4>}
          <dl className="grid grid-cols-[5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 [overflow-wrap:anywhere]">
            {before && (
              <>
                <dt className="text-ink-subtle">Before</dt>
                <dd className="text-ink-subtle">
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
  if (field === "name" || field === "description") return <>{details[field] || "None"}</>;
  if (field !== "cover") return <>{shortLink(details.links?.[field] ?? "None")}</>;
  if (!details.coverUrl) return <>None</>;
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={details.coverUrl} alt={alt} className="h-16 w-48 max-w-full rounded-md object-cover grayscale" />
  );
}

/** ["name", "x", "cover"] → "Name, X and cover" */
function sentence(fields: DetailsField[]): string {
  const words = fields.map((field, i) => (i === 0 || PROPER.includes(field) ? LABEL[field] : LABEL[field].toLowerCase()));
  const last = words.pop();
  return words.length > 0 ? `${words.join(", ")} and ${last}` : `${last}`;
}
