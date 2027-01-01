"use client";

import { EmptyState, NotLoaded } from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import type { Campaign } from "@/entities/campaign";
import type { HolderDto } from "@/lib/api/client";
import { useApiHolders } from "@/lib/hooks/api";

export interface HoldersProps {
  /** The largest first. */
  holders: (HolderDto & { tag?: string })[];
  /** There are smaller ones, which the server did not give. */
  atLeast: boolean;
}

interface HoldersOfProps {
  campaign: Pick<Campaign, "address" | "creator">;
  as: React.ComponentType<HoldersProps>;
}

/** Whoever has money in a campaign, shown one way or another, or what stands in place of them. */
export function HoldersOf({ campaign, as: Holders }: HoldersOfProps) {
  const me = useWallet().address?.toLowerCase();
  const creator = campaign.creator.address.toLowerCase();
  const { data, isLoading, refetch } = useApiHolders(campaign.address);

  if (!data) return <NotLoaded isLoading={isLoading} onRetry={refetch} className="h-[280px]" />;
  if (data.total === 0) {
    return <EmptyState title="No holders yet" description="Whoever puts money into this campaign shows here." />;
  }
  const holders = data.holders.map((h) => ({
    ...h,
    tag: h.account === me ? "You" : h.account === creator ? "Creator" : undefined,
  }));
  return <Holders holders={holders} atLeast={data.total > holders.length} />;
}
