import { api, type ReadInit } from "./api/client";
import { campaignMeta, isStored, type CampaignMeta } from "./metadata";

/** Everybody who opens the page waits for this. */
const PATIENCE_MS = 1_500;

/**
 * What a campaign is called, for the title of its page and the preview of a link to it. The server asks for it before
 * the page goes out.
 */
export async function pageDetails(address: string): Promise<CampaignMeta> {
  const ask = (init: ReadInit) => api.metadata(address as `0x${string}`, { ...init, timeout: PATIENCE_MS });
  try {
    const kept = await ask({ next: { revalidate: 300 } });
    // People share a campaign in its first minutes, and messengers keep the preview they see first. An answer from
    // before it had a name must not get there.
    return isStored(kept) ? kept : await ask({ cache: "no-store" });
  } catch {
    return campaignMeta(address);
  }
}
