import type { OrderSide } from "@/entities/market";

export const SIDE: Record<OrderSide, string> = { bid: "Bid", ask: "Ask" };

/** In a table: green for who buys, red for who sells. */
export function Side({ side }: { side: OrderSide }) {
  return <span className={side === "bid" ? "text-success" : "text-danger"}>{SIDE[side]}</span>;
}
