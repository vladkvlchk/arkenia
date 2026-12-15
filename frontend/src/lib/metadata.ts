// Off-chain campaign details. CampaignV4 stores no name, description or cover on-chain; they come
// from the backend, where each campaign's creator stores them. The demo campaigns too.
export interface CampaignMeta {
  name: string;
  description: string;
  coverUrl?: string;
}

/** The details of a campaign that the backend has none for: a name made from the address. */
export function campaignMeta(address?: string): CampaignMeta {
  return { name: derivedName(address), description: "" };
}

/** What a campaign is called while nobody has named it. The backend makes the same name. */
function derivedName(address?: string): string {
  return `Campaign ${address ? `${address.slice(0, 6)}…${address.slice(-4)}` : "Campaign"}`;
}

/** True for a name that was only made from the address. */
export function isDerivedName(address: string, name: string): boolean {
  return name.toLowerCase() === derivedName(address).toLowerCase();
}
