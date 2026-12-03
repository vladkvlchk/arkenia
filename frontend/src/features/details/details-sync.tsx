"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/shared/ui";
import { API_ENABLED } from "@/shared/config";
import { startDetailsSync, type DetailsEvent } from "@/lib/details";
import { useAllPendingDetails } from "@/lib/details/hooks";

/**
 * Publishes pending campaign details in the background, on every page, and reminds the creator of
 * the ones that still need a signature.
 */
export function DetailsSync() {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!API_ENABLED) return;
    return startDetailsSync((event) => {
      if (event.type === "saved" || event.type === "done") {
        for (const key of ["metadata", "campaign", "details-history"]) {
          void queryClient.invalidateQueries({ queryKey: ["v3", key, event.record.campaign] });
        }
        void queryClient.invalidateQueries({ queryKey: ["v3", "campaigns"] });
      }
      // Other open tabs do the same work. Only the one being looked at talks about it.
      const message = toastFor(event);
      if (message && document.visibilityState === "visible") toast(message);
    });
  }, [toast, queryClient]);

  return API_ENABLED ? <UnsignedReminder /> : null;
}

function toastFor(event: DetailsEvent): Parameters<ReturnType<typeof useToast>["toast"]>[0] | undefined {
  const { name, txHash } = event.record;
  switch (event.type) {
    case "created":
      return { title: "Campaign created", description: `Sign a message to publish “${name}”.`, intent: "success", txHash };
    case "saved":
      return undefined; // the cover is still on its way
    case "done":
      return { title: "Campaign details published", intent: "success" };
    case "forgotten":
      return event.because === "superseded"
        ? {
            title: "Newer details are already published",
            description: `“${name}” was typed before they were saved, so it was not published.`,
            intent: "info",
          }
        : {
            title: "Campaign not created",
            description: `The transaction for “${name}” failed or was cancelled.`,
            intent: "danger",
            txHash,
          };
  }
}

/** Shown on every page but the campaign's own, which has the full story. */
function UnsignedReminder() {
  const pathname = usePathname();
  const unsigned = useAllPendingDetails()
    .filter((r) => r.stage === "signing" && !r.prompting)
    .pop();
  if (!unsigned?.campaign || pathname?.toLowerCase().startsWith(`/campaign/${unsigned.campaign}`)) return null;

  return (
    <div role="status" className="border-b border-warning/15 bg-warning-soft">
      <div className="mx-auto flex min-h-9 max-w-6xl items-center justify-center gap-2 px-4 py-1.5 text-[13px] text-warning">
        <span className="truncate">“{unsigned.name}” is not published yet.</span>
        <Link
          href={`/campaign/${unsigned.campaign}`}
          className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80"
        >
          Finish
        </Link>
      </div>
    </div>
  );
}
