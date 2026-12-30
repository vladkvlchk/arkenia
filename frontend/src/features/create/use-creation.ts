"use client";

import { useWallet } from "@/shared/lib/mock-wallet";
import { TOKEN_ADDRESS } from "@/shared/config";
import type { Step } from "@/entities/transaction";
import { useSignDetails } from "@/features/details/use-sign-details";
import { createCampaignWithDetails, type CoverImage } from "@/lib/details";
import { useCreateCampaign } from "@/lib/hooks/campaign";

export interface NewCampaign {
  address: `0x${string}`;
  name: string;
  txHash: `0x${string}`;
}

/**
 * The transaction creates the campaign; its name and cover follow in the background. They are in
 * this browser's storage before the wallet opens, so from here on nothing can lose them: not a
 * closed tab, not a server that is down. See lib/details.
 */
export function useCreation(onCreated: (campaign: NewCampaign) => void) {
  const wallet = useWallet();
  const { createCampaign } = useCreateCampaign();
  const sign = useSignDetails();

  return (name: string, description: string, cover: CoverImage | undefined): Step => {
    let creation: ReturnType<typeof createCampaignWithDetails>;
    let created: Awaited<typeof creation>;

    return {
      label: "Create campaign",
      noun: "Campaign creation",
      about: name,
      // One promise covers both, the wallet and the network. The window wants to know when the one is over.
      send: () =>
        new Promise((sent, stopped) => {
          creation = createCampaignWithDetails(
            {
              creator: wallet.address!.toLowerCase() as `0x${string}`,
              name,
              description,
              cover: cover ?? { kind: "none" },
            },
            async () => {
              const txHash = await createCampaign(TOKEN_ADDRESS as `0x${string}`);
              sent(txHash);
              return txHash;
            }
          );
          creation.catch(stopped);
        }),
      confirm: async () => {
        created = await creation;
        return created.txHash;
      },
      onDone: () => {
        onCreated({ address: created.campaign, name, txHash: created.txHash });
        if (created.recordId) void sign(created.recordId);
      },
    };
  };
}
