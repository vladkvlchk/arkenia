import { parseEventLogs } from "viem";
import { getPublicClient } from "wagmi/actions";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory";
import { FACTORY_ADDRESS, wagmiConfig } from "../config";
import { waitForReceipt } from "../tx/confirm";
import { failedRequest, refusalOf } from "../tx/refused";
import { CreationFailed } from "./machine";
import type { Address, Hex } from "./types";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * The campaign that a creation transaction made. Throws `CreationFailed` once it is certain that
 * it made none; any other error only means that it is not known yet.
 */
export async function findCampaign(txHash: Hex, creator: Address): Promise<Address> {
  let replaced = false;
  const client = getPublicClient(wagmiConfig);
  const receipt = await waitForReceipt(client, {
    hash: txHash,
    // Speeding a transaction up replaces it too, but then it still creates the campaign.
    onReplaced: () => (replaced = true),
  });
  if (receipt.status !== "success") {
    throw new CreationFailed("reverted", receipt.transactionHash, await refusalOf(client, receipt));
  }

  // Another contract may emit an event that looks the same, and a bundled transaction may create
  // campaigns for several people. Only our factory's event for this creator counts.
  const created = parseEventLogs({ abi: campaignV4FactoryAbi, logs: receipt.logs, eventName: "CampaignCreated" }).find(
    (log) => same(log.address, FACTORY_ADDRESS) && same(log.args.creator, creator)
  );
  if (!created) {
    const refusal = failedRequest(receipt, creator)?.refusal;
    throw new CreationFailed(replaced ? "replaced" : "reverted", receipt.transactionHash, refusal);
  }
  return created.args.campaign;
}
