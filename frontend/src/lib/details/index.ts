/**
 * Campaign details that the server does not have yet: one store for the whole app, wired to this
 * browser's disk, the API, the chain and the wallet. Screens use what is exported here.
 */

import { signMessage } from "wagmi/actions";
import { API_ENABLED } from "@/shared/config";
import { api } from "../api/client";
import { activeChain, wagmiConfig } from "../config";
import { findCampaign } from "./chain";
import * as create from "./create";
import { timeOf } from "./machine";
import { signDetails, type SignResult } from "./sign";
import { browserStorage } from "./storage";
import { createDetailsStore } from "./store";
import { startSync, type DetailsEvent } from "./sync";
import type { Address, Hex, NewDetails, PendingDetails } from "./types";

export const detailsStore = createDetailsStore(browserStorage(), activeChain.id);

export const startDetailsSync = (onEvent: (event: DetailsEvent) => void) =>
  startSync({ store: detailsStore, server: api, findCampaign }, onEvent);

/** Opens the wallet and, once the angel has signed, lets the sync publish the details. */
export const requestSignature = (id: string): Promise<SignResult> =>
  signDetails(
    {
      store: detailsStore,
      server: api,
      signMessage: (account, message) => signMessage(wagmiConfig, { account, message }),
    },
    id
  );

export const createCampaignWithDetails = (details: NewDetails, sendTransaction: () => Promise<Hex>) =>
  create.createCampaign({ store: API_ENABLED ? detailsStore : undefined, findCampaign }, details, sendTransaction);

export function findPending(records: readonly PendingDetails[], campaign: string | undefined) {
  return records.find((r) => r.campaign !== undefined && r.campaign === campaign?.toLowerCase());
}

/**
 * Starts a change to an existing campaign. `stored` is the server's version it was typed over. An
 * unpublished change of this campaign is replaced, and may already be on the server by now.
 */
export function changeDetails(
  campaign: Address,
  details: NewDetails,
  stored: { issuedAt?: string } | undefined
): string {
  const replaced = findPending(detailsStore.all(), campaign);
  const basedOn = Math.max(timeOf(stored?.issuedAt), timeOf(replaced?.issuedAt), replaced?.basedOn ?? 0);
  return detailsStore.add(details, { stage: "signing", campaign: campaign.toLowerCase() as Address, basedOn }).id;
}

export const discardDetails = (id: string) => detailsStore.remove(id);

export { CreationFailed } from "./machine";
export { isDeclined, StillMining } from "./create";
export { COVER_TYPES, coverUrl, CoverRefused, readCover, type CoverImage } from "./cover";
export type { DetailsEvent } from "./sync";
export type { CoverChange, PendingDetails } from "./types";
