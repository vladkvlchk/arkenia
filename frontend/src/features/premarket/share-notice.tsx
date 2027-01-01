import type { OrderSide } from "@/entities/market";
import { Notice } from "@/shared/ui";

/**
 * What the viewer should know of shares before they change hands, whichever way: with an order of their own or with
 * one of somebody else. The creator chooses what is paid on them, and when. So a buyer depends on the creator's
 * word, and a seller may face somebody who knows more: the creator can buy just before a payout, from any wallet.
 */
export function ShareNotice({ side }: { side: OrderSide }) {
  return side === "bid" ? (
    <Notice tone="warning" title="Shares pay what the creator returns">
      It can be more than you pay now, or nothing at all. Shares can&apos;t be refunded, only sold.
    </Notice>
  ) : (
    <Notice tone="warning" title="The next profit goes to the buyer">
      Whoever holds the shares when the creator returns profit gets it. Only the creator knows when that will be, and
      they can be the buyer.
    </Notice>
  );
}
