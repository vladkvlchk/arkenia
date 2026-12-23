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
const left = ({ orders }: ReturnType<typeof useLiveOrders>) => orders.map((o) => [o.id, o.remaining]);

const ask = order({ id: "a", remaining: 60, filled: 40 });
const bid = order({ id: "b", side: "bid", price: 1.2 });

beforeEach(() => answer(ask, bid));

describe("useLiveOrders", () => {
  it("makes the book of the same orders as the lists", () => {
    answer(ask, order({ id: "c", remaining: 15 }), order({ id: "d", price: 1.4 }), bid, order({ id: "e", side: "bid", price: 1.3 }));
    const { book, lastPrice } = live().result.current;

    expect(book).toEqual({
      bids: [{ price: 1.3, size: 100 }, { price: 1.2, size: 100 }],
      // Two orders at one price are one level.
      asks: [{ price: 1.4, size: 100 }, { price: 1.5, size: 75 }],
    });
    expect(lastPrice).toBe(1.4);
  });

  it("has nothing to show before the server has answered", () => {
    useApiOrderBook.mockReturnValue({ data: undefined });

    expect(live().result.current).toMatchObject({ orders: [], trades: [], book: { bids: [], asks: [] } });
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
    expect(result.current.book.asks).toEqual([{ price: 1.5, size: 29.6 }]);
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
