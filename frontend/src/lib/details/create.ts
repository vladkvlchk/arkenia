/** Creating a campaign together with its details, from the form to the campaign's address. */

import type { DetailsStore } from "./store";
import { CreationFailed } from "./machine";
import type { Address, Hex, NewDetails } from "./types";

interface Deps {
  /** Absent when there is no server to send details to: then only the campaign is created. */
  store?: DetailsStore;
  findCampaign: (txHash: Hex, angel: Address) => Promise<Address>;
}

/** The disk gets this long to take the details before the wallet opens without them being safe. */
const SAVE_FIRST_MS = 1_000;

/** The transaction is out, and the network has not confirmed it for a long time. */
export class StillMining extends Error {
  constructor(public readonly txHash: Hex) {
    super("The network has not confirmed the transaction yet.");
    this.name = "StillMining";
  }
}

export async function createCampaign(
  { store, findCampaign }: Deps,
  details: NewDetails,
  sendTransaction: () => Promise<Hex>
): Promise<{ campaign: Address; txHash: Hex; recordId?: string }> {
  const recordId = store && (await startRecord(store, details));

  try {
    let txHash: Hex;
    try {
      txHash = await sendTransaction();
    } catch (e) {
      // Declined means it was never sent. After any other error it may have been, so keep the
      // details: if the campaign does appear, they are offered on its page.
      if (recordId && isDeclined(e)) store!.remove(recordId);
      throw e;
    }
    if (recordId) store!.update(recordId, { stage: "mining", txHash });

    let campaign: Address;
    try {
      campaign = await findCampaign(txHash, details.angel);
    } catch (e) {
      if (!(e instanceof CreationFailed)) throw new StillMining(txHash);
      if (recordId) store!.remove(recordId);
      throw e;
    }
    campaign = campaign.toLowerCase() as Address;
    // Another tab may have seen the receipt first, and may be further on by now.
    if (recordId && store!.get(recordId)?.stage === "mining") store!.update(recordId, { stage: "signing", campaign });
    return { campaign, txHash, recordId };
  } finally {
    if (recordId) store!.release(recordId); // from here on, the sync takes care of it
  }
}

/** Before the wallet opens: on a phone, switching to the wallet app may unload this page. */
async function startRecord(store: DetailsStore, details: NewDetails): Promise<string> {
  const { id, saved } = store.add(details, { stage: "wallet", basedOn: 0 });
  store.hold(id);
  await Promise.race([saved, new Promise((resolve) => setTimeout(resolve, SAVE_FIRST_MS))]);
  return id;
}

/** EIP-1193: the person said no. wagmi and viem wrap it, so look through the causes. */
export function isDeclined(error: unknown): boolean {
  for (let e = error as { code?: number; name?: string; cause?: unknown } | undefined, i = 0; e && i < 10; i++) {
    if (e.code === 4001 || e.name === "UserRejectedRequestError") return true;
    e = e.cause as typeof e;
  }
  return false;
}
