"use client";

import { useAccount, usePublicClient, useSignTypedData, useWriteContract } from "wagmi";
import { campaignContract } from "../contracts";
import { activeChain } from "../config";
import { refusal } from "../tx/declined";

type Addr = `0x${string}`;

/** Off-chain signable order. `isSell`: maker sells cohort shares for USDC; else maker buys. */
export interface Order {
  maker: Addr;
  isSell: boolean;
  cohortId: bigint;
  shareAmount: bigint;
  usdcAmount: bigint; // total USDC for the full shareAmount
  nonce: bigint;
  deadline: bigint; // unix seconds
  /** What a share of the cohort had been paid when this was signed (`LiveCohort.accRay`). The next payout ends it. */
  accRay: bigint;
}

// Must match CampaignV4's ORDER_TYPEHASH field order exactly.
const ORDER_TYPES = {
  Order: [
    { name: "maker", type: "address" },
    { name: "isSell", type: "bool" },
    { name: "cohortId", type: "uint256" },
    { name: "shareAmount", type: "uint256" },
    { name: "usdcAmount", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
    { name: "accRay", type: "uint256" },
  ],
} as const;

/** What the contract says of an order that is over for good. */
const OVER = ["StaleOrder", "OrderInactive", "OrderExpired", "Overfill", "BadSignature"];

/**
 * Premarket: EIP-712 order signing (gasless) + on-chain settlement.
 * The signed order is stored off-chain (backend order book); `fillOrder` settles it on-chain.
 * The EIP-712 domain is per-campaign (verifyingContract = the clone), matching the contract's
 * `DOMAIN_SEPARATOR` — a signature for one campaign/chain cannot be replayed on another.
 */
export function usePremarket(campaign: Addr) {
  const { signTypedDataAsync, ...sign } = useSignTypedData();
  const { writeContractAsync, ...write } = useWriteContract();
  const { address: account } = useAccount();
  const client = usePublicClient();
  const c = campaignContract(campaign);

  const domain = {
    name: "CampaignV4",
    version: "1",
    chainId: activeChain.id,
    verifyingContract: campaign,
  } as const;

  return {
    sign,
    write,
    /** Sign an order off-chain. Returns the signature to store in the order book: 65 bytes, or more from a smart wallet. */
    signOrder: (order: Order) =>
      signTypedDataAsync({ domain, types: ORDER_TYPES, primaryType: "Order", message: order }),
    /** Taker fills (part of) a maker's signed order. */
    fillOrder: async (order: Order, signature: Addr, fillShares: bigint) => {
      const fill = { ...c, functionName: "fillOrder", args: [order, signature, fillShares], chainId: activeChain.id } as const;
      // An order can end at any moment, and the contract takes the network fee for saying so. Here the same answer is
      // free. Any other refusal is left to the wallet: a machine of the network may not have seen the approval yet.
      await client?.simulateContract({ ...fill, account }).catch((error) => {
        if (OVER.includes(refusal(error) ?? "")) throw error;
      });
      return writeContractAsync(fill);
    },
    /** Maker cancels a specific order by its exact fields. */
    cancelOrder: (order: Order) =>
      writeContractAsync({ ...c, functionName: "cancelOrder", args: [order], chainId: activeChain.id }),
    /** Maker bulk-cancels every order with nonce < `nonce`. */
    invalidateOrdersBelow: (nonce: bigint) =>
      writeContractAsync({ ...c, functionName: "invalidateOrdersBelow", args: [nonce], chainId: activeChain.id }),
  };
}
