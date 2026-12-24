"use client";

import { useState } from "react";
import { Notice, Summary, SummaryRow } from "@/shared/ui";
import { TransactionDialog, useTransaction, type Transaction } from "@/entities/transaction";
import { fmtCount, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { usePremarket } from "@/lib/hooks/premarket";
import { SIDE } from "./side";
import { fillable } from "./signed-order";

interface CancelDialogProps {
  tx: Transaction;
  order: ApiOrder;
  /** After it is confirmed. The list of orders does not know of it yet. */
  onCancelled: (orderId: string) => void;
}

/**
 * One window that takes an order out of the book, and what opens it. It belongs beside a list of orders: a row is
 * gone as soon as its order is, and with the last row the whole list.
 */
export function useCancelOrder(onCancelled: CancelDialogProps["onCancelled"]) {
  const tx = useTransaction();
  const [order, setOrder] = useState<ApiOrder>();
  return {
    cancel: (next: ApiOrder) => {
      setOrder(next);
      tx.open();
    },
    dialog: order && <CancelDialog tx={tx} order={order} onCancelled={onCancelled} />,
  };
}

function CancelDialog({ tx, order, onCancelled }: CancelDialogProps) {
  const { cancelOrder } = usePremarket(order.campaignAddress);
  const side = SIDE[order.side];
  const what = `${side} for ${fmtCount(order.remaining, "share")} of round ${order.cohortIndex}`;
  return (
    <TransactionDialog
      tx={tx}
      title="Cancel order?"
      back="Keep order"
      steps={[
        {
          label: "Cancel order",
          noun: "Order removal",
          about: what,
          result: `${what} is off the market. Nobody can fill it any more.`,
          send: () => cancelOrder(fillable(order)),
          onDone: () => onCancelled(order.id),
        },
      ]}
      notice={
        <Notice title="The order is removed from the market">
          You keep your {order.side === "ask" ? "shares" : TOKEN_SYMBOL} and can place a new order at any time.
        </Notice>
      }
    >
      <Summary>
        <SummaryRow label="Side">{side}</SummaryRow>
        <SummaryRow label="Price per share">
          {fmtPrice(order.price)} {TOKEN_SYMBOL}
        </SummaryRow>
        <SummaryRow label="Remaining">{fmtMoney(order.remaining)}</SummaryRow>
      </Summary>
    </TransactionDialog>
  );
}
