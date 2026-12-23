"use client";

import { useMemo, useState } from "react";
import type { OrderBook, OrderSide } from "@/entities/market";
import { sumTokens } from "@/shared/lib/format";
import { useApiOrderBook } from "@/lib/hooks/api";
import { useCancelled } from "./use-cancelled";

/** As it was typed. An order holds a total, cut off after six decimals, so a price made of it is a hair too low. */
const asTyped = (price: number) => Math.round(price * 1e6) / 1e6;

/**
 * The live orders of a round, with what the viewer has just done to them: a cancelled order is left out, and shares
 * that were taken are off. The server hears of both up to 15 seconds later.
 */
export function useLiveOrders(campaign: `0x${string}`, round: number) {
  const { data, isLoading, refetch } = useApiOrderBook(round > 0 ? campaign : undefined, round);
  const { live, onCancelled } = useCancelled(data?.orders);
  /** What the viewer has left in an order. That only ever becomes less, so the smaller number is the newer one. */
  const [left, setLeft] = useState<ReadonlyMap<string, number>>(new Map());

  const orders = useMemo(
    () =>
      live
        ?.map((o) => ({ ...o, price: asTyped(o.price), remaining: Math.min(o.remaining, left.get(o.id) ?? Infinity) }))
        .filter((o) => o.remaining > 0),
    [live, left]
  );

  // From the same orders as every list on the page, so that they always agree.
  const book: OrderBook = useMemo(() => {
    const levels = (side: OrderSide) => {
      const sizes = new Map<number, number>();
      for (const o of orders ?? []) if (o.side === side) sizes.set(o.price, (sizes.get(o.price) ?? 0) + o.remaining);
      return [...sizes].map(([price, size]) => ({ price, size }));
    };
    return {
      bids: levels("bid").sort((a, b) => b.price - a.price),
      asks: levels("ask").sort((a, b) => a.price - b.price),
    };
  }, [orders]);

  return {
    /** Undefined until the server has told about this round. */
    market: data && orders && { orders, book, lastPrice: data.book.lastPrice, trades: data.trades },
    isLoading,
    refetch: () => void refetch(),
    onCancelled,
    onTaken(id: string, shares: number) {
      const before = orders?.find((o) => o.id === id)?.remaining ?? 0;
      setLeft((prev) => new Map(prev).set(id, sumTokens([before, -shares])));
    },
  };
}
