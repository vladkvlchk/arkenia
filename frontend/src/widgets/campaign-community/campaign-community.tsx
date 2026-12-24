"use client";

import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/shared/ui";
import type { Campaign } from "@/entities/campaign";
import { HolderPositions } from "@/features/holders/holder-positions";
import { HoldersOf } from "@/features/holders/holders-of";
import { TopHolders } from "@/features/holders/top-holders";
import { ApiError } from "@/lib/api/client";
import { useApiHolders } from "@/lib/hooks/api";

/** The people around a campaign: below everything that it says about itself. */
export function CampaignCommunity({ campaign }: { campaign: Pick<Campaign, "address" | "creator"> }) {
  const { error } = useApiHolders(campaign.address);
  // The server has not seen the campaign yet, or is older than this page: there is nobody to show.
  if (error instanceof ApiError && error.status === 404) return null;

  return (
    <Tabs defaultValue="top" className="min-w-0">
      <TabsList>
        <TabsTrigger value="top">Top holders</TabsTrigger>
        <TabsTrigger value="positions">Positions</TabsTrigger>
      </TabsList>
      <TabsContent value="top" className="mt-5">
        <HoldersOf campaign={campaign} as={TopHolders} />
      </TabsContent>
      <TabsContent value="positions" className="mt-5">
        <HoldersOf campaign={campaign} as={HolderPositions} />
      </TabsContent>
    </Tabs>
  );
}
