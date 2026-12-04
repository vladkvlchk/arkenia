import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { OrderBook } from "@/entities/market";
import { OrderBookPanel } from "./order-book-panel";

/**
 * The book is read at a glance, so the two numbers that must be right are the
 * best price on each side and the spread between them. Both are derived, and a
 * derived price that is wrong looks exactly like a price that is right.
 */
const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;

function book(overrides: Partial<OrderBook> = {}): OrderBook {
  return {
    campaignAddress: CAMPAIGN,
    cohortIndex: 2,
    bids: [
      { price: 1.2, size: 400 },
      { price: 1.15, size: 200 },
    ],
    asks: [
      { price: 1.3, size: 300 },
      { price: 1.35, size: 100 },
    ],
    ...overrides,
  };
}

describe("OrderBookPanel empty states", () => {
  it("invites the first order when the book has no levels", () => {
    render(<OrderBookPanel book={book({ bids: [], asks: [] })} />);

    expect(screen.getByText("No open orders for this cohort")).toBeInTheDocument();
  });

  // maxSize is derived with Math.max over both sides; on an empty book that is
  // -Infinity, and every depth bar would be sized from it.
  it("shows the empty state rather than a book with no data", () => {
    render(<OrderBookPanel />);

    expect(screen.getByText("No open orders for this cohort")).toBeInTheDocument();
    expect(screen.queryByText("Size")).not.toBeInTheDocument();
  });
});

describe("OrderBookPanel pricing", () => {
  it("quotes the best price on each side", () => {
    render(<OrderBookPanel book={book()} />);

    expect(screen.getAllByText("1.200")).not.toHaveLength(0);
    expect(screen.getAllByText("1.300")).not.toHaveLength(0);
  });

  /**
   * The spread is quoted against the mid price, not against either side.
   * (1.30 − 1.20) / 1.25 is 8.00%; against the bid it would read 8.33% and
   * against the ask 7.69% — all plausible, only one correct.
   */
  it("quotes the spread against the mid price", () => {
    render(<OrderBookPanel book={book()} />);

    expect(screen.getByText("spread 8.00%")).toBeInTheDocument();
  });

  // A one-sided book has no spread to quote, and rendering one from a missing
  // side would produce NaN.
  it("omits the spread when only one side has orders", () => {
    render(<OrderBookPanel book={book({ asks: [] })} />);

    expect(screen.queryByText(/spread/)).not.toBeInTheDocument();
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument();
  });

  /**
   * Orders here never fill each other, so a bid can rest above an ask. The spread of such a
   * book is negative: −197.81% for a bid at 200 and an ask at 1.1, a number nobody can use.
   */
  it("says that the prices cross instead of quoting a negative spread", () => {
    render(<OrderBookPanel book={book({ bids: [{ price: 200, size: 0.88 }] })} />);

    expect(screen.getByText("bid above ask")).toBeInTheDocument();
    expect(screen.queryByText(/spread/)).not.toBeInTheDocument();
  });

  it("says so when the best bid equals the best ask", () => {
    render(<OrderBookPanel book={book({ bids: [{ price: 1.3, size: 1 }] })} />);

    expect(screen.getByText("bid equals ask")).toBeInTheDocument();
  });

  it("still lists the resting side of a one-sided book", () => {
    render(<OrderBookPanel book={book({ asks: [] })} />);

    expect(screen.getByText("Bid")).toBeInTheDocument();
    expect(screen.getAllByText("1.200")).not.toHaveLength(0);
  });
});

describe("OrderBookPanel depth", () => {
  // Depth is drawn relative to the largest level across both sides, so a level
  // reads the same width whichever side it sits on.
  it("scales each level against the deepest level in the book", () => {
    render(<OrderBookPanel book={book()} />);

    const levels = screen.getAllByRole("listitem");
    const widthOf = (index: number) =>
      levels[index]
        .querySelector<HTMLElement>("span[aria-hidden]")
        ?.style.getPropertyValue("--depth");

    // Deepest level is the 400-size bid; the 200-size bid is half of it.
    expect(widthOf(0)).toBe("100%");
    expect(widthOf(1)).toBe("50%");
  });

  it("lists every level given, on both sides", () => {
    render(<OrderBookPanel book={book()} />);

    expect(screen.getAllByRole("listitem")).toHaveLength(4);
  });
});

describe("OrderBookPanel picking a price", () => {
  it("hands the clicked price to the order form", async () => {
    const user = userEvent.setup();
    const onPickPrice = vi.fn();
    render(<OrderBookPanel book={book()} onPickPrice={onPickPrice} />);

    await user.click(screen.getByRole("button", { name: /Use the price 1\.300/ }));
    expect(onPickPrice).toHaveBeenCalledWith(1.3);

    await user.click(screen.getByRole("button", { name: /Use the price 1\.150/ }));
    expect(onPickPrice).toHaveBeenLastCalledWith(1.15);
  });

  it("says what a level holds to a screen reader", () => {
    render(<OrderBookPanel book={book()} onPickPrice={vi.fn()} />);

    expect(
      screen.getByRole("button", { name: "Use the price 1.200: a bid for 400 shares" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Use the price 1.300: an ask for 300 shares" })
    ).toBeInTheDocument();
  });

  it("counts a single share as one share", () => {
    render(<OrderBookPanel book={book({ asks: [{ price: 1.3, size: 1 }] })} onPickPrice={vi.fn()} />);

    expect(screen.getByRole("button", { name: "Use the price 1.300: an ask for 1 share" })).toBeInTheDocument();
  });

  it("offers nothing to click without a form to fill", () => {
    render(<OrderBookPanel book={book()} />);

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
