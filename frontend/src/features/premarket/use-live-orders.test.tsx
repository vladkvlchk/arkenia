import { act, renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiOrder } from "@/lib/api/client";
import { order } from "./test-helpers";
import { useLiveOrders } from "./use-live-orders";

/**
 * The server hears of a transaction up to 15 seconds late. Until then the page has to remember by itself what the
 * viewer has just bought or cancelled: an order that still looks whole invites a purchase that will be refused.
 */
const { useApiOrderBook } = vi.hoisted(() => ({ useApiOrderBook: vi.fn() }));
vi.mock("@/lib/hooks/api", () => ({ useApiOrderBook }));

const answer = (...orders: ApiOrder[]) =>
  useApiOrderBook.mockReturnValue({ data: { orders, book: { bids: [], asks: [], lastPrice: 1.4 }, trades: [] } });

const live = () => renderHook(() => useLiveOrders("0x1", 2));
const left = ({ market }: ReturnType<typeof useLiveOrders>) => market?.orders.map((o) => [o.id, o.remaining]);

const ask = order({ id: "a", remaining: 60, filled: 40 });
const bid = order({ id: "b", side: "bid", price: 1.2 });

beforeEach(() => answer(ask, bid));

describe("useLiveOrders", () => {
  it("makes the book of the same orders as the lists", () => {
    answer(ask, order({ id: "c", remaining: 15 }), order({ id: "d", price: 1.4 }), bid, order({ id: "e", side: "bid", price: 1.3 }));
    const { market } = live().result.current;

    expect(market?.book).toEqual({
      bids: [{ price: 1.3, size: 100 }, { price: 1.2, size: 100 }],
      // Two orders at one price are one level.
      asks: [{ price: 1.4, size: 100 }, { price: 1.5, size: 75 }],
    });
    expect(market?.lastPrice).toBe(1.4);
  });

  // 0.7 shares at 1.234567 are 0.864196 USDC, cut off, and that is 1.23456571 for each. Nobody has typed that.
  it("gives the price that was typed, and not what is left of it in the total", () => {
    answer(order({ id: "a", price: 1.14999999 }), order({ id: "c", price: 1.15 }));
    const { market } = live().result.current;

    expect(market?.orders.map((o) => o.price)).toEqual([1.15, 1.15]);
    expect(market?.book.asks).toEqual([{ price: 1.15, size: 200 }]);
  });

  /** "No orders yet" would be a statement about the market. Before the server has answered, nobody has made it. */
  it("says nothing about the market before the server has", () => {
    const refetch = vi.fn();
    useApiOrderBook.mockReturnValue({ data: undefined, isLoading: true, refetch });
    const { market, isLoading, refetch: ask } = live().result.current;
    ask();

    expect(market).toBeUndefined();
    expect(isLoading).toBe(true);
    expect(refetch).toHaveBeenCalled();
  });

  it("asks nothing about a campaign without rounds", () => {
    renderHook(() => useLiveOrders("0x1", 0));

    expect(useApiOrderBook).toHaveBeenLastCalledWith(undefined, 0);
  });
});

describe("useLiveOrders after a purchase", () => {
  it("takes the shares off, once more after each purchase", () => {
    const { result } = live();

    act(() => result.current.onTaken("a", 10));
    expect(left(result.current)).toEqual([["a", 50], ["b", 100]]);
    act(() => result.current.onTaken("a", 20.4));
    expect(left(result.current)).toEqual([["a", 29.6], ["b", 100]]);
    expect(result.current.market?.book.asks).toEqual([{ price: 1.5, size: 29.6 }]);
  });

  it("leaves out an order that was taken whole", () => {
    const { result } = live();
    act(() => result.current.onTaken("a", 60));

    expect(left(result.current)).toEqual([["b", 100]]);
  });

  // This order had been filled by 40 before. The next answer, still without the purchase, must not undo it.
  it("does not grow back with an answer that is behind", () => {
    const { result, rerender } = live();
    act(() => result.current.onTaken("a", 10));
    answer(ask);
    rerender();

    expect(left(result.current)).toEqual([["a", 50]]);
  });

  it("does not take the shares off twice once the server knows", () => {
    const { result, rerender } = live();
    act(() => result.current.onTaken("a", 10));

    answer({ ...ask, remaining: 50, filled: 50 });
    rerender();
    expect(left(result.current)).toEqual([["a", 50]]);

    // Somebody else has bought too.
    answer({ ...ask, remaining: 30, filled: 70 });
    rerender();
    expect(left(result.current)).toEqual([["a", 30]]);
  });
});

describe("useLiveOrders after a cancellation", () => {
  it("leaves the order out, also with an answer that is behind", () => {
    const { result, rerender } = live();
    act(() => result.current.onCancelled("b"));
    expect(left(result.current)).toEqual([["a", 60]]);

    answer(ask, bid);
    rerender();

    expect(left(result.current)).toEqual([["a", 60]]);
  });
});
