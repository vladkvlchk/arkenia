"use client";

import { useWriteContract } from "wagmi";
import type { Cohort } from "@/entities/campaign";
import { useLast } from "@/shared/lib/use-last";
import { campaignContract, factoryContract, tokenContract } from "../contracts";
import { activeChain } from "../config";
import { isNotThere, useReads } from "./reads";

type Addr = `0x${string}`;

/**
 * V4 on-chain hooks layer. Presentational components (from the design pass) plug their
 * `// TODO(onchain)` seams into these. All reads are batched via multicall; all writes return
 * a tx hash promise via wagmi's writeContractAsync so the UI can await + toast.
 *
 * NOTE: deposit/refund/claim/etc. are `nonReentrant` and pull/settle on-chain — the UI should
 * refetch reads after a confirmed tx (wagmi useWaitForTransactionReceipt → invalidate).
 */

// ─────────────────────────── reads ───────────────────────────

/** All campaign clone addresses from the factory. */
export function useCampaigns() {
  const { data, ...rest } = useReads([{ ...factoryContract, functionName: "getCampaigns" }]);
  return { campaigns: (data?.[0] as Addr[] | undefined) ?? [], ...rest };
}

/**
 * True while the factory takes no new campaigns for the token of this site. Its owner can say so at any moment, and
 * creating one then fails, after all the steps of the form. Until the network has answered it is false.
 */
export function useIsCreationPaused(): boolean {
  const { data } = useReads([{ ...factoryContract, functionName: "allowedTokens", args: [tokenContract.address] }], {
    every: 5 * 60_000,
  });
  return data?.[0] === false;
}

export interface CampaignSummary {
  creator: Addr;
  token: Addr;
  /** The creator has closed the pool for good: no new deposits. */
  poolClosed: boolean;
  poolTotal: bigint;
  currentCohort: bigint;
  totalShares: bigint;
}

/**
 * Core campaign state in one multicall, and the proof that it is a campaign at all.
 *
 * Anyone can deploy a contract that answers every one of these questions, and then keeps whatever is sent to it. A
 * link to it would open a page of this site, with a form that lets it take a person's USDC. So what an address says
 * about itself counts for nothing until the factory names it among those that it has created.
 */
export function useCampaignSummary(campaign?: Addr) {
  const c = campaign && campaignContract(campaign);
  const { data, error, ...rest } = useReads(
    c
      ? [
          { ...factoryContract, functionName: "getCampaigns" },
          { ...c, functionName: "creator" },
          { ...c, functionName: "token" },
          { ...c, functionName: "poolTotal" },
          { ...c, functionName: "currentCohort" },
          { ...c, functionName: "totalShares" },
          { ...c, functionName: "poolClosed" },
        ]
      : []
  );
  const isCreatedHere = data && (data[0] as Addr[]).some((a) => a.toLowerCase() === campaign?.toLowerCase());
  const summary: CampaignSummary | undefined = isCreatedHere
    ? {
        creator: data[1] as Addr,
        token: data[2] as Addr,
        poolTotal: data[3] as bigint,
        currentCohort: data[4] as bigint,
        totalShares: data[5] as bigint,
        poolClosed: data[6] as boolean,
      }
    : undefined;
  // While the network is asked again, its last word stands.
  const isThere = useLast(`${campaign}`, isCreatedHere ?? (isNotThere(error) ? false : undefined));
  return {
    summary,
    /** The network has answered, and there is no campaign at this address. */
    isMissing: isThere === false,
    ...rest,
  };
}

/** What an account can take back from the pool of a campaign, 1:1. Undefined until the network has said it. */
export function useRefundable(campaign?: Addr, user?: Addr): bigint | undefined {
  const { data } = useReads(
    campaign && user ? [{ ...campaignContract(campaign), functionName: "refundableOf", args: [user] }] : []
  );
  return data?.[0] as bigint | undefined;
}

/**
 * Whether the contract would refuse to fill an order of this account for the round. What is left of a deposit has to
 * be written up to that round first, by a transaction of its own. Who has never had a deposit has nothing to write
 * up, and can begin with an order. Undefined until the network has said it.
 */
export function useNeedsSettling(campaign: Addr, user: Addr | undefined, round: number, rounds: Cohort[]) {
  const c = campaignContract(campaign);
  const { data } = useReads(
    user
      ? [
          { ...c, functionName: "settledUpTo", args: [user] },
          { ...c, functionName: "refundableOf", args: [user] },
        ]
      : []
  );
  if (!data || rounds.some((r) => r.yourShares === undefined)) return undefined;
  const settledUpTo = Number(data[0]);
  const hasRest = (data[1] as bigint) > 0n || rounds.some((r) => r.index > settledUpTo && r.yourShares);
  return settledUpTo < round && hasRest;
}

/** What an account has of the token, and how much of it the spender may take. */
export function useToken(user?: Addr, spender?: Addr) {
  const { data } = useReads(
    user
      ? [
          { ...tokenContract, functionName: "balanceOf", args: [user] },
          { ...tokenContract, functionName: "allowance", args: [user, spender ?? user] },
        ]
      : []
  );
  return {
    /** Undefined until the network has said it. */
    balance: data?.[0] as bigint | undefined,
    /** Nothing until then: to approve once too often does no harm. */
    allowance: (data?.[1] as bigint | undefined) ?? 0n,
  };
}

// ─────────────────────────── writes ───────────────────────────

/** Believer + creator actions against one campaign. Each returns a tx-hash promise. */
export function useCampaignActions(campaign: Addr) {
  const { writeContractAsync, ...rest } = useWriteContract();
  const c = campaignContract(campaign);
  // Pin every write to the target chain so the wallet is forced to switch (or the send is
  // blocked) rather than silently transacting on whatever network it happens to be on.
  const chainId = activeChain.id;
  return {
    ...rest,
    deposit: (amount: bigint) => writeContractAsync({ ...c, functionName: "deposit", args: [amount], chainId }),
    refund: (amount: bigint) => writeContractAsync({ ...c, functionName: "refund", args: [amount], chainId }),
    settleTo: (user: Addr, toCohort: bigint) =>
      writeContractAsync({ ...c, functionName: "settleTo", args: [user, toCohort], chainId }),
    // creator-only (revert for anyone else):
    withdraw: (amount: bigint) => writeContractAsync({ ...c, functionName: "withdraw", args: [amount], chainId }),
    returnFunds: (amount: bigint, cohortId: bigint) =>
      writeContractAsync({ ...c, functionName: "returnFunds", args: [amount, cohortId], chainId }),
    returnFundsToAll: (amount: bigint) =>
      writeContractAsync({ ...c, functionName: "returnFundsToAll", args: [amount], chainId }),
    /** One-way: the pool takes no new deposits, ever again. */
    closePool: () => writeContractAsync({ ...c, functionName: "closePool", chainId }),
  };
}

/**
 * Takes the viewer's profit out of a campaign: from the given cohorts, and with it whatever belongs to none. Not one
 * of the actions above, because "Claim all" goes from one campaign to the next.
 */
export function useClaim() {
  const { writeContractAsync } = useWriteContract();
  return (campaign: Addr, cohortIds: number[]) =>
    writeContractAsync({
      ...campaignContract(campaign),
      functionName: "claim",
      args: [cohortIds.map(BigInt)],
      chainId: activeChain.id,
    });
}

/** ERC20 approve + testnet faucet. */
export function useTokenActions() {
  const { writeContractAsync, ...rest } = useWriteContract();
  const chainId = activeChain.id;
  return {
    ...rest,
    approve: (spender: Addr, amount: bigint) =>
      writeContractAsync({ ...tokenContract, functionName: "approve", args: [spender, amount], chainId }),
    faucet: () => writeContractAsync({ ...tokenContract, functionName: "faucet", chainId }),
  };
}

/** Create a new campaign via the factory (token must be whitelisted). */
export function useCreateCampaign() {
  const { writeContractAsync, ...rest } = useWriteContract();
  const chainId = activeChain.id;
  return {
    ...rest,
    createCampaign: (token: Addr) =>
      writeContractAsync({ ...factoryContract, functionName: "createCampaign", args: [token], chainId }),
  };
}
