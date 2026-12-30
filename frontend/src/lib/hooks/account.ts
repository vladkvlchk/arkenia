"use client";

import { formatUnits } from "viem";
import { sumTokens } from "@/shared/lib/format";
import type { AccountPosition } from "../api/client";
import { campaignContract } from "../contracts";
import { useApiAccountPositions } from "./api";
import { useReads } from "./reads";

type Addr = `0x${string}`;
const toNum = (x: bigint) => Number(formatUnits(x, 6));

/**
 * What an account has in every campaign. Only the server knows where that is. How much of it is profit to claim is
 * asked of the chain, which knows of a claim at once: the server hears of it up to 15 seconds later, and would offer
 * the same profit again in between. As long as the chain says nothing, the server's figures stand.
 */
export function useAccountPositions(account?: Addr) {
  const { data: server, isLoading, refetch } = useApiAccountPositions(account);
  const listed = server?.positions ?? [];

  // For each campaign: what belongs to no cohort, and then every cohort, which the contract adds that to.
  const { data } = useReads(
    listed.flatMap((p) =>
      [[], ...p.cohorts.map((c) => [BigInt(c.index)])].map((cohortIds) => ({
        ...campaignContract(p.campaignAddress),
        functionName: "pendingRewardOf",
        args: [account, cohortIds],
      }))
    )
  );

  let next = 0;
  const positions = listed.map((p): AccountPosition => {
    if (!data) return p;
    const [accrued, ...withAccrued] = data.slice(next, (next += 1 + p.cohorts.length)) as bigint[];
    const cohorts = p.cohorts.map((c, i) => ({
      ...c,
      claimable: toNum(withAccrued[i] > accrued ? withAccrued[i] - accrued : 0n),
    }));
    return {
      ...p,
      cohorts,
      accrued: toNum(accrued),
      totalClaimable: sumTokens([toNum(accrued), ...cohorts.map((c) => c.claimable)]),
    };
  });

  return {
    /** Undefined for as long as the server has not answered. */
    positions: server && positions,
    /**
     * Profit so far, taken out or not. Both parts from one answer of the server, so that a claim, which moves money
     * from one to the other, does not change the sum for a while. Undefined if the server does not say.
     */
    earned:
      server?.claimed === undefined ? undefined : sumTokens([server.claimed, ...listed.map((p) => p.totalClaimable)]),
    isLoading,
    refetch,
  };
}
