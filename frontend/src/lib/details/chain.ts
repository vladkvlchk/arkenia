import { parseEventLogs } from "viem";
import { getPublicClient } from "wagmi/actions";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory";
import { FACTORY_ADDRESS, wagmiConfig } from "../config";
import { waitForReceipt } from "../tx/confirm";
import { CreationFailed } from "./machine";
import type { Address, Hex } from "./types";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The campaign that a creation transaction made. Throws `CreationFailed` once it is certain that
 * it made none; any other error only means that it is not known yet.
 */
export async function findCampaign(txHash: Hex, creator: Address): Promise<Address> {
  let replaced = false;
  const receipt = await waitForReceipt(getPublicClient(wagmiConfig), {
    hash: txHash,
    // Speeding a transaction up replaces it too, but then it still creates the campaign.
    onReplaced: () => (replaced = true),
  });
  if (receipt.status !== "success") throw new CreationFailed("reverted", receipt.transactionHash);

  // Another contract may emit an event that looks the same, and a bundled transaction may create
  // campaigns for several people. Only our factory's event for this creator counts.
  const created = parseEventLogs({ abi: campaignV4FactoryAbi, logs: receipt.logs, eventName: "CampaignCreated" }).find(
    (log) => same(log.address, FACTORY_ADDRESS) && same(log.args.creator, creator)
  );
  if (!created) throw new CreationFailed(replaced ? "replaced" : "reverted", receipt.transactionHash);
  return created.args.campaign;
}
