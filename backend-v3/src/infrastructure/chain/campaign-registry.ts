/** CampaignRegistry over viem: reads the factory and the campaign at the head of the chain. */

import type { PublicClient } from "viem";
import type { CampaignRegistry } from "../../application/ports.js";
import type { Address } from "../../domain/types.js";
import { campaignV4Abi } from "../abi/campaignV4.js";
import { campaignV4FactoryAbi } from "../abi/campaignV4Factory.js";

/** Short enough not to hide a new campaign for longer than a client waits between two attempts. */
const LIST_TTL_MS = 1_000;

export class ViemCampaignRegistry implements CampaignRegistry {
  private list?: { readAt: number; campaigns: Promise<readonly Address[]> };

  constructor(
    private readonly client: Pick<PublicClient, "readContract">,
    private readonly factory: Address
  ) {}

  async creatorOf(campaign: Address): Promise<Address | null> {
    // The factory's own list is the only proof. Anyone can deploy a copy of the contract and name
    // themselves its creator, so a campaign's answer about itself is worth nothing on its own.
    const created = await this.created();
    if (!created.some((address) => address.toLowerCase() === campaign.toLowerCase())) return null;
    const creator = await this.client.readContract({
      address: campaign,
      abi: campaignV4Abi,
      functionName: "creator",
    });
    return creator.toLowerCase() as Address;
  }

  /**
   * Anyone can ask about any address, signed or not. Sharing one read between the questions of the
   * same second keeps a flood of them from using up the RPC quota.
   */
  private created(): Promise<readonly Address[]> {
    if (!this.list || Date.now() - this.list.readAt >= LIST_TTL_MS) {
      this.list = {
        readAt: Date.now(),
        campaigns: this.client.readContract({
          address: this.factory,
          abi: campaignV4FactoryAbi,
          functionName: "getCampaigns",
        }),
      };
    }
    return this.list.campaigns;
  }
}
