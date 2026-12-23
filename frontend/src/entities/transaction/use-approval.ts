"use client";

import { maxUint256 } from "viem";
import { TOKEN_SYMBOL } from "@/shared/config";
import { useWallet } from "@/shared/lib/mock-wallet";
import { useToken, useTokenActions } from "@/lib/hooks/campaign";
import type { Step } from "./use-transaction";

/** The step that lets a contract take the token from this wallet, for as long as it still may not. */
export function useApproval(spender: `0x${string}`) {
  const { address } = useWallet();
  const { allowance } = useToken(address, spender);
  const { approve } = useTokenActions();

  return (amount: bigint): Step[] =>
    allowance >= amount
      ? []
      : [
          {
            label: `Approve ${TOKEN_SYMBOL}`,
            noun: "Approval",
            approval: true,
            send: () => approve(spender, maxUint256),
          },
        ];
}
