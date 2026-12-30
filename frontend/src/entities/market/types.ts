/** Shares of a round, traded between investors. A price is in USDC for one share. */

export type OrderSide = "bid" | "ask";

export interface OrderLevel {
  price: number;
  size: number;
}

export interface OrderBook {
  /** The best one first: bids fall, asks rise. */
  bids: OrderLevel[];
  asks: OrderLevel[];
}
