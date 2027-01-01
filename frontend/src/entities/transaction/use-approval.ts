"use client";

import { formatUnits, parseUnits } from "viem";
import { TOKEN_SYMBOL } from "@/shared/config";
import { toAmountString } from "@/shared/lib/amount";
import { fmtMoney } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import type { ApiOrder } from "@/lib/api/client";
import { useApiAccountOrders } from "@/lib/hooks/api";
import { useToken, useTokenActions } from "@/lib/hooks/campaign";
import type { Step } from "./use-transaction";

/**
 * The step that lets a campaign take the token from this wallet, for as long as it may not take enough.
 *
 * It never asks for more than is needed: whatever a contract may take is what a flaw in it could cost. But an
 * approval replaces the one before, and the open bids of this wallet are paid from the same one. They are counted
 * in, or a deposit would use up what a bid needs, and nobody could fill that bid any more.
 */
export function useApproval(campaign: `0x${string}`) {
  const { address } = useWallet();
  const { allowance } = useToken(address, campaign);
  const { approve } = useTokenActions();
  const { data: orders = [] } = useApiAccountOrders(address);
  const promised = promisedTo(campaign, orders);

  return (amount: bigint): Step[] => {
    const needed = amount + promised;
    if (allowance >= needed) return [];
    return [
      {
        // Somebody who approved 10 and then types 20 has to approve again.
        id: `approve ${needed}`,
        label: `Approve ${TOKEN_SYMBOL}`,
        amount: inWords(needed),
        note: promised > 0n ? `${inWords(promised)} of it is for your open bids` : undefined,
        noun: "Approval",
        approval: true,
        send: () => approve(campaign, needed),
      },
    ];
  };
}

const inWords = (amount: bigint) => `${fmtMoney(Number(formatUnits(amount, 6)))} ${TOKEN_SYMBOL}`;

/** What the open bids of an account can still take from its wallet, in one campaign. */
function promisedTo(campaign: string, orders: ApiOrder[]): bigint {
  return orders
    .filter((o) => o.side === "bid" && o.campaignAddress.toLowerCase() === campaign.toLowerCase())
    .reduce((sum, { remaining, fill: { order } }) => {
      const shares = BigInt(order.shareAmount);
      const left = parseUnits(toAmountString(remaining), 6);
      // Up: with a fraction too little, the last fill would fail.
      return sum + (left * BigInt(order.usdcAmount) + shares - 1n) / shares;
    }, 0n);
}
