import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { OpenOrders } from "./open-orders";
import { CAMPAIGN, ME, order } from "./test-helpers";

/**
 * A cancellation costs a transaction, and it goes by the exact fields of the order. The button has to say which order
 * it is about, and the window has to stay when the row it was opened from is gone.
 */
const { cancelOrder, waitForTransactionReceipt } = vi.hoisted(() => ({
  cancelOrder: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: "connected" }) }));
vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ cancelOrder }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const bid = order({ side: "bid", price: 1.1, maker: ME, deadline: "2026-09-09T10:00:00.000Z" });
const ask = order({ side: "ask", price: 1.6, size: 40, maker: ME, deadline: "2026-09-08T10:00:00.000Z" });
const dialog = () => within(screen.getByRole("dialog"));

function list(orders: ApiOrder[]) {
  const onCancelled = vi.fn();
  const view = render(<OpenOrders orders={orders} onCancelled={onCancelled} />, { wrapper: ToastProvider });
  return { onCancelled, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  cancelOrder.mockResolvedValue("0xcancelled");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("OpenOrders", () => {
  it("explains what will be here", () => {
    list([]);

    expect(screen.getByText("You have no open orders in this round")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("begins with the one that expires first", () => {
    list([bid, ask]);

    const sides = screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")[1].textContent);
    expect(sides).toEqual(["1.60", "1.10"]);
  });

  it("renders a dash rather than an invalid date", () => {
    list([order({ maker: ME, deadline: "" })]);

    expect(screen.queryByText(/Invalid Date/)).not.toBeInTheDocument();
  });
});

describe("OpenOrders cancelling", () => {
  it("cancels the order of its row, by the fields that were signed", async () => {
    const user = userEvent.setup();
    const { onCancelled, rerender } = list([bid, ask]);
    await user.click(screen.getByRole("button", { name: "Cancel the ask at 1.60" }));

    expect(screen.getByRole("dialog", { name: "Cancel order?" })).toHaveTextContent("You keep your shares");
    expect(dialog().getByText("Remaining").parentElement).toHaveTextContent("40");
    expect(cancelOrder).not.toHaveBeenCalled();
    await user.click(dialog().getByRole("button", { name: "Cancel order" }));
    await screen.findByRole("dialog", { name: "Done" });

    expect(cancelOrder).toHaveBeenCalledWith({
      maker: ME,
      isSell: true,
      cohortId: 2n,
      shareAmount: 40_000_000n,
      usdcAmount: 64_000_000n,
      nonce: 42n,
      deadline: 1_788_000_000n,
      accRay: 0n,
    });
    expect(onCancelled).toHaveBeenCalledWith(ask.id);

    // The page takes the order out of the list now. The window still has to say what has happened.
    rerender(<OpenOrders orders={[]} onCancelled={onCancelled} />);
    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent("Ask for 40 shares of round 2 is off the market.");
  });

  // "Cancel" would be unclear on a window that is about cancelling.
  it("offers to keep the order, and does", async () => {
    const user = userEvent.setup();
    const { onCancelled } = list([bid]);
    await user.click(screen.getByRole("button", { name: "Cancel the bid at 1.10" }));
    expect(screen.getByRole("dialog")).toHaveTextContent(`You keep your ${TOKEN_SYMBOL}`);
    await user.click(dialog().getByRole("button", { name: "Keep order" }));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(cancelOrder).not.toHaveBeenCalled();
    expect(onCancelled).not.toHaveBeenCalled();
  });

  it("leaves the order in the book when it is declined", async () => {
    cancelOrder.mockRejectedValue(new Error("User rejected the request"));
    const user = userEvent.setup();
    const { onCancelled } = list([bid]);
    await user.click(screen.getByRole("button", { name: "Cancel the bid at 1.10" }));
    await user.click(dialog().getByRole("button", { name: "Cancel order" }));

    expect(await screen.findByText("Order removal cancelled")).toBeInTheDocument();
    expect(onCancelled).not.toHaveBeenCalled();
  });
});
