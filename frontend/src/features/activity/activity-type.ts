import type { ActivityItem, ActivityType } from "@/entities/campaign";

export const ACTIVITY: Record<ActivityType, string> = {
  deposit: "Deposit",
  refund: "Refund",
  withdraw: "Sent to work",
  return: "Profit returned",
  claim: "Claim",
  close: "Deposits closed",
  buy: "Bought shares",
  sell: "Sold shares",
  order: "Order listed",
};

/**
 * What happened. A server that is newer than this page may know of more, and its rows are shown all the same,
 * under the name it uses.
 */
export const nameOf = ({ type }: Pick<ActivityItem, "type">): string => ACTIVITY[type] ?? type;

/** A return may be for all rounds at once, and one claim takes from all of them: the chain names no round then. */
export function roundOf({ type, cohortIndex }: Pick<ActivityItem, "type" | "cohortIndex">): string | undefined {
  if (cohortIndex !== undefined) return `round ${cohortIndex}`;
  return type === "return" ? "all rounds" : undefined;
}
