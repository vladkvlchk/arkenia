export const PERIODS = [
  { value: "all", label: "All time" },
  { value: "7", label: "Last 7 days" },
  { value: "30", label: "Last 30 days" },
  { value: "90", label: "Last 90 days" },
] as const;

export type Period = (typeof PERIODS)[number]["value"];

const DAY_MS = 86_400_000;

/** Something without a known date belongs to no period but the whole of time. */
export function isWithin(iso: string, period: Period): boolean {
  return period === "all" || Date.now() - Date.parse(iso) <= Number(period) * DAY_MS;
}
