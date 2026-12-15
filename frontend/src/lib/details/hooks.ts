"use client";

import { useEffect, useSyncExternalStore } from "react";
import type { CampaignMetadataDto } from "../api/client";
import { detailsStore, discardDetails, findPending } from "./index";
import { timeOf } from "./machine";
import type { Address, PendingDetails } from "./types";

const NONE: readonly PendingDetails[] = [];

/** All pending details of this browser. Reads what an earlier visit left behind on first use. */
export function useAllPendingDetails(): readonly PendingDetails[] {
  return useSyncExternalStore(subscribe, detailsStore.all, () => NONE);
}

function subscribe(listener: () => void) {
  void detailsStore.load();
  return detailsStore.subscribe(listener);
}

/** The pending details of one campaign. Forgets them if the server turns out to hold newer ones. */
export function usePendingDetails(
  campaign: Address | undefined,
  stored?: Pick<CampaignMetadataDto, "issuedAt">
): PendingDetails | undefined {
  const record = findPending(useAllPendingDetails(), campaign);
  const outdated = record && isOutdated(record, stored?.issuedAt) ? record.id : undefined;
  useEffect(() => {
    if (outdated) discardDetails(outdated);
  }, [outdated]);
  return outdated ? undefined : record;
}

/** A transaction without a receipt after this long was dropped, or replaced by one we do not know. */
const LOST_AFTER_MS = 10 * 60_000;

/** What this creator typed into the create form, of which nobody can tell any more what became. */
export function useLostDetails(creator: Address | undefined): PendingDetails | undefined {
  const now = Date.now();
  return useAllPendingDetails()
    .filter((r) => !r.campaign && r.creator === creator?.toLowerCase() && !detailsStore.isHeld(r.id))
    .filter((r) => r.stage === "wallet" || now - r.createdAt > LOST_AFTER_MS)
    .pop();
}

/** True when the server holds a version that is newer than this one will ever be. */
export function isOutdated(record: PendingDetails, storedIssuedAt: string | undefined): boolean {
  return timeOf(storedIssuedAt) > (timeOf(record.issuedAt) || record.basedOn);
}
