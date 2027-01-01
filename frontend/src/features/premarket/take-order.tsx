"use client";

import { useState } from "react";
import { formatUnits, parseUnits } from "viem";
import { NumberInput, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, useApproval, useTransaction, type Transaction } from "@/entities/transaction";
import { useWallet } from "@/shared/lib/mock-wallet";
import { toAmountString } from "@/shared/lib/amount";
import { fmtCount, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { usePremarket } from "@/lib/hooks/premarket";
import { ShareNotice } from "./share-notice";
import { fillable } from "./signed-order";

interface TakeOrderProps {
  campaign: `0x${string}`;
  /** Viewer's shares in this round: the most that can be sold to a bid. Undefined until the network has said it. */
  yourShares?: number;
  /** After the fill is confirmed. The list of orders does not know of it yet. */
  onTaken: (orderId: string, shares: number) => void;
}

/**
 * One window that takes an order of somebody else, in part or as a whole, and what opens it. It belongs beside a
 * list of orders and not in a row of it: a row is gone as soon as its order is filled.
 */
export function useTakeOrder(props: TakeOrderProps) {
  const tx = useTransaction();
  const [order, setOrder] = useState<ApiOrder>();
  return {
    take: (next: ApiOrder) => {
      setOrder(next);
      tx.open();
    },
    // Another order starts from an empty amount: the one typed was meant for a different price.
    dialog: order && <TakeDialog key={order.id} tx={tx} order={order} {...props} />,
  };
}

function TakeDialog({ tx, campaign, order, yourShares, onTaken }: TakeOrderProps & { tx: Transaction; order: ApiOrder }) {
  const premarket = usePremarket(campaign);
  const approval = useApproval(campaign);
  const { tokenBalance } = useWallet();
  const [amount, setAmount] = useState("");

  const { price, remaining, cohortIndex: round } = order;
  const buying = order.side === "ask";
  const shares = parseFloat(amount) || 0;
  const base = parseUnits(amount || "0", 6);

  // As the contract counts it: a buyer pays the last fraction, a seller goes without it.
  const wanted = BigInt(order.fill.order.shareAmount);
  const paid = BigInt(order.fill.order.usdcAmount);
  const cost = buying ? (base * paid + wanted - 1n) / wanted : (base * paid) / wanted;
  const balance = tokenBalance === undefined ? undefined : parseUnits(toAmountString(tokenBalance), 6);
  const affordable = balance === undefined ? remaining : Number(formatUnits((balance * wanted) / paid, 6));
  const most = Math.min(remaining, buying ? affordable : yourShares ?? remaining);

  let error: string | undefined;
  if (shares > remaining) {
    error = `Only ${fmtCount(remaining, "share")} ${remaining === 1 ? "remains" : "remain"} in this order`;
  } else if (!buying && yourShares !== undefined && shares > yourShares) {
    error = `You hold ${fmtCount(yourShares, "share")} in this round`;
  } else if (buying && balance !== undefined && cost > balance) {
    error = `You have only ${fmtMoney(tokenBalance!)} ${TOKEN_SYMBOL}`;
  }

  const label = buying ? "Buy shares" : "Sell shares";
  const what = `${fmtCount(shares, "share")} of round ${round}`;
  const whatIs = `${what} ${shares === 1 ? "is" : "are"}`;

  return (
    <TransactionDialog
      tx={tx}
      title={label}
      disabled={base === 0n || !!error}
      steps={[
        ...(buying ? approval(cost) : []),
        {
          label,
          noun: buying ? "Purchase" : "Sale",
          about: `${what} at ${fmtPrice(price)} ${TOKEN_SYMBOL}`,
          result: buying ? `${whatIs} yours now.` : `${whatIs} sold, and the ${TOKEN_SYMBOL} is in your wallet.`,
          send: () => premarket.fillOrder(fillable(order), order.fill.signature, base),
          onDone: () => {
            onTaken(order.id, shares);
            setAmount("");
          },
        },
      ]}
      notice={
        <>
          <ShareNotice side={buying ? "bid" : "ask"} />
          <p className="text-xs text-ink-subtle">
            The order is not reserved for you. If it is filled or cancelled first, or ends with a payout, nothing moves,
            and you pay the network fee at most.
          </p>
        </>
      }
    >
      <Summary>
        <SummaryRow label="Round">Round {round}</SummaryRow>
        <SummaryRow label="Price per share">
          {fmtPrice(price)} {TOKEN_SYMBOL}
        </SummaryRow>
        <SummaryRow label={buying ? "For sale" : "Wanted"}>{fmtCount(remaining, "share")}</SummaryRow>
      </Summary>
      <NumberInput
        size="md"
        label="Shares"
        value={amount}
        onChange={setAmount}
        placeholder="0"
        max={most}
        error={error}
      />
      <Summary className="border-t border-line pt-5">
        <SummaryRow label={buying ? "You pay" : "You receive"} large>
          <TokenAmount value={error ? 0 : Number(formatUnits(cost, 6))} />
        </SummaryRow>
      </Summary>
    </TransactionDialog>
  );
}
