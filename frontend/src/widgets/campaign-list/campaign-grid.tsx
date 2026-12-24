import { CampaignTeaser, type Campaign } from "@/entities/campaign";

export const CAMPAIGN_GRID = "grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:gap-[34px]";

export function CampaignGrid({ campaigns }: { campaigns: Campaign[] }) {
  return (
    <div className={CAMPAIGN_GRID}>
      {campaigns.map((c) => (
        <CampaignTeaser key={c.address} campaign={c} />
      ))}
    </div>
  );
}
