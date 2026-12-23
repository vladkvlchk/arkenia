import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderBook as Book } from "@/entities/market";
import { OrderBook } from "./order-book";

/** People read a price off the book and act on it. A price that is wrong looks exactly like one that is right. */
const BOOK: Book = {
  bids: [
    { price: 1.2, size: 400 },
    { price: 1.15, size: 200 },
  ],
  asks: [
    { price: 1.3, size: 300 },
    { price: 1.35, size: 1 },
  ],
};

const book = (change: Partial<Book> = {}, onPickPrice = vi.fn()) => {
  render(<OrderBook book={{ ...BOOK, ...change }} onPickPrice={onPickPrice} />);
  return onPickPrice;
};
const level = (price: string) => screen.getByRole("button", { name: new RegExp(`^Use the price ${price.replace(".", "\\.")}:`) });

describe("OrderBook", () => {
  it("invites the first order where there is none", () => {
    book({ bids: [], asks: [] });

    expect(screen.getByText("No orders yet")).toBeInTheDocument();
    expect(screen.queryByText("Size")).not.toBeInTheDocument();
  });

  it("says of every level what it is and how much it holds", () => {
    book();

    expect(screen.getAllByRole("button").map((b) => b.getAttribute("aria-label"))).toEqual([
      "Use the price 1.20: a bid for 400 shares",
      "Use the price 1.15: a bid for 200 shares",
      "Use the price 1.30: an ask for 300 shares",
      "Use the price 1.35: an ask for 1 share",
    ]);
  });

  it("hands the price that was pressed to the order form", async () => {
    const onPickPrice = book();
    await userEvent.click(level("1.15"));

    expect(onPickPrice).toHaveBeenCalledWith(1.15);
  });

  // One scale for both sides: equal amounts are equally long wherever they stand.
  it("draws every level against the largest one of the book", () => {
    book();
    const width = (price: string) => level(price).querySelector<HTMLElement>("[aria-hidden]")!.style.width;

    expect([width("1.20"), width("1.15"), width("1.30")]).toEqual(["100%", "50%", "75%"]);
  });

  it("shows no more levels than a glance takes in", () => {
    book({ asks: Array.from({ length: 12 }, (_, i) => ({ price: 2 + i, size: 1 })) });

    expect(within(screen.getAllByRole("list")[1]).getAllByRole("button")).toHaveLength(8);
  });
});

describe("OrderBook spread", () => {
  it("is what a buyer and a seller are apart", () => {
    book();

    expect(screen.getByText(/^Spread/)).toHaveTextContent(`Spread0.10 ${TOKEN_SYMBOL}`);
  });

  it("is left out where only one side is there", () => {
    book({ asks: [] });

    expect(screen.queryByText(/Spread/)).not.toBeInTheDocument();
    expect(level("1.20")).toBeInTheDocument();
  });

  /** Orders never fill each other here, so a bid can stand above an ask: a spread of −198.90 helps nobody. */
  it.each([
    [200, "Bid above ask"],
    [1.3, "Bid equals ask"],
  ])("is not made up where a bid at %s meets an ask at 1.3", (price, text) => {
    book({ bids: [{ price, size: 1 }] });

    expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText(/Spread/)).not.toBeInTheDocument();
  });
});
