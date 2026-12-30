import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { RestingOrders } from "./resting-orders";
import { order } from "./test-helpers";

// The orders of other people. How one is taken: take-order.test.tsx.

const prices = () => screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")[1].textContent);

describe("RestingOrders", () => {
  it("explains an empty book", () => {
    render(<RestingOrders orders={[]} onTake={vi.fn()} />);

    expect(screen.getByText("Nobody else has an order here")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  // Somebody who sells is somebody to buy from.
  it("says what the viewer would do, not what the maker does, and opens that very order", async () => {
    const onTake = vi.fn();
    const ask = order({ side: "ask" });
    render(<RestingOrders orders={[ask, order({ side: "bid" })]} onTake={onTake} />);

    expect(screen.getByRole("button", { name: "Sell" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Buy" }));

    expect(onTake).toHaveBeenCalledWith(ask);
  });

  it("begins with the best offer of each side", async () => {
    const orders = [
      order({ side: "ask", price: 1.4 }),
      order({ side: "bid", price: 1.1 }),
      order({ side: "ask", price: 1.3 }),
      order({ side: "bid", price: 1.2 }),
    ];
    render(<RestingOrders orders={orders} onTake={vi.fn()} />);
    expect(prices()).toEqual(["1.20", "1.10", "1.30", "1.40"]);

    await userEvent.click(screen.getByRole("button", { name: "Price" }));
    expect(prices()).toEqual(["1.40", "1.30", "1.20", "1.10"]);
  });
});
