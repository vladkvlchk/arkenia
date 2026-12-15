import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { ApiError, type ApiOrder } from "@/lib/api/client";
import { OrderTicket } from "./order-ticket";

/**
 * An order is an EIP-712 intent: once signed and published, anyone can fill it
 * on-chain at exactly the numbers it carries. There is no confirmation step
 * behind it and no way to unsee a bad signature, so the assertions here are
 * about the struct that gets signed rather than about the form that produced it.
 */
const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
const WALLET = "0x1234567890abcdef1234567890abcdef12345678" as const;

/**
 * vi.mock factories are hoisted above every declaration in the file, so a
 * factory that reads a plain const at call time — as the api mock below does
 * for `submitOrder` — throws before a single test runs. vi.hoisted lifts these
 * with it. The `let` bindings further down are safe without it because the
 * factories that read them only do so inside an arrow, long after setup.
 */
const { signOrder, submitOrder, approve, settleTo, waitForTransactionReceipt } = vi.hoisted(() => ({
  signOrder: vi.fn(),
  submitOrder: vi.fn(),
  approve: vi.fn(),
  settleTo: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

let allowance = 0n;
let balance = 0n;
let balanceRead = true;
let settledUpTo = 0n;
let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));

vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ signOrder }) }));

vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({ settleTo }),
  useTokenActions: () => ({ approve }),
  useToken: () => ({ allowance, balance, isSuccess: balanceRead }),
}));

vi.mock("@/lib/api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/client")>()),
  api: { submitOrder },
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
  useReadContract: () => ({ data: settledUpTo }),
}));

function ticket(props: Partial<React.ComponentProps<typeof OrderTicket>> = {}) {
  return (
    <ToastProvider>
      <OrderTicket
        campaign={CAMPAIGN}
        cohortIndex={2}
        currentCohort={2}
        yourShares={500}
        cohortShares={10_000}
        {...props}
      />
    </ToastProvider>
  );
}

function renderTicket(props: Partial<React.ComponentProps<typeof OrderTicket>> = {}) {
  return render(ticket(props));
}

const OTHER = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;

/** A resting order in the cohort's book. Only what the ticket reads is realistic. */
function order(overrides: Partial<ApiOrder> = {}): ApiOrder {
  const side = overrides.side ?? "ask";
  const maker = overrides.maker ?? OTHER;
  return {
    id: `${side}-${overrides.price ?? 1.1}`,
    campaignAddress: CAMPAIGN,
    cohortIndex: 2,
    side,
    price: 1.1,
    size: 2,
    filled: 0,
    remaining: 2,
    status: "live",
    maker,
    placedAt: "2026-09-08T10:00:00.000Z",
    deadline: "2026-09-15T10:00:00.000Z",
    fill: {
      order: {
        maker,
        isSell: side === "ask",
        cohortId: "2",
        shareAmount: "2000000",
        usdcAmount: "2200000",
        nonce: "1",
        deadline: "1789000000",
      },
      signature: "0xsignature",
    },
    ...overrides,
  };
}

async function placeOrder(
  user: ReturnType<typeof userEvent.setup>,
  { side, price, size }: { side: "Buy" | "Sell"; price: string; size: string }
) {
  if (side === "Sell") await user.click(screen.getByRole("tab", { name: "Sell" }));
  await user.type(screen.getByLabelText(/Price per share/), price);
  await user.type(screen.getByLabelText("Shares"), size);
  await user.click(screen.getByRole("button", { name: side === "Buy" ? "Sign bid" : "Sign ask" }));
}

function signedOrder() {
  return signOrder.mock.calls.at(-1)?.[0];
}

beforeEach(() => {
  // Date.now() feeds the nonce and the deadline; pinning the clock makes both
  // assertable instead of merely "some bigint".
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date("2026-09-08T12:00:00.000Z"));
  vi.clearAllMocks();
  allowance = maxUint256;
  balance = 1_000_000_000n; // 1 000 in token units
  balanceRead = true;
  settledUpTo = 5n;
  wallet = {
    status: "connected",
    address: WALLET,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
  signOrder.mockResolvedValue("0xsignature");
  submitOrder.mockResolvedValue({ id: "order-1" });
  approve.mockResolvedValue("0xapprove");
  settleTo.mockResolvedValue("0xsettle");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", transactionHash: hash }));
});

afterEach(() => vi.useRealTimers());

describe("OrderTicket validation", () => {
  it("keeps the ticket unsigned until both legs are filled in", async () => {
    const user = userEvent.setup();
    renderTicket();

    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();

    await user.type(screen.getByLabelText(/Price per share/), "1.2");
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();

    await user.type(screen.getByLabelText("Shares"), "100");
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeEnabled();
  });

  it("refuses to sell more shares than the cohort holds", async () => {
    const user = userEvent.setup();
    renderTicket({ yourShares: 500 });

    await user.click(screen.getByRole("tab", { name: "Sell" }));
    await user.type(screen.getByLabelText(/Price per share/), "1.2");
    await user.type(screen.getByLabelText("Shares"), "600");

    expect(screen.getByRole("alert")).toHaveTextContent("You hold 500 shares in this cohort");
    expect(screen.getByRole("button", { name: "Sign ask" })).toBeDisabled();
  });

  it("lets a bid buy up to what the others hold", async () => {
    const user = userEvent.setup();
    renderTicket({ yourShares: 0, cohortShares: 600 });

    await user.type(screen.getByLabelText(/Price per share/), "1.2");
    await user.type(screen.getByLabelText("Shares"), "600");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeEnabled();
  });

  /**
   * A cohort never grows: its supply is fixed when the creator withdraws, and a bid buys
   * from the other holders only. A bid for 5 000 shares of a 10-share cohort can never
   * fill past 10, it only shows depth that is not there.
   */
  it("refuses a bid for more shares than the others hold", async () => {
    const user = userEvent.setup();
    renderTicket({ yourShares: 9.999999, cohortShares: 10 });

    await user.type(screen.getByLabelText(/Price per share/), "0.05");
    await user.type(screen.getByLabelText("Shares"), "5000");

    expect(screen.getByRole("alert")).toHaveTextContent("Others hold only 0.000001 shares in this cohort");
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();
  });

  // 6.8 − 3.2 is 3.5999999999999996 in floats. Typing the limit itself must pass.
  it("accepts a bid for exactly what the others hold", async () => {
    const user = userEvent.setup();
    renderTicket({ yourShares: 3.2, cohortShares: 6.8 });

    await user.type(screen.getByLabelText(/Price per share/), "1");
    await user.type(screen.getByLabelText("Shares"), "3.6");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeEnabled();
  });

  it("shows how much a bid can buy: the others' shares, or the balance at this price", async () => {
    const user = userEvent.setup();
    balance = 50_000_000n; // 50 in token units
    renderTicket({ yourShares: 0, cohortShares: 400 });

    expect(screen.getByText("You can buy 400")).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Price per share/), "0.5");
    expect(screen.getByText("You can buy 100")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Max" }));
    expect(screen.getByLabelText("Shares")).toHaveValue("100");
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeEnabled();
  });

  /**
   * A fill pulls the bid's USDC from the maker's wallet. A bid the wallet cannot pay for
   * rests like any other, and whoever tries to fill it pays gas for a failed transaction.
   */
  it("refuses a bid that costs more than the wallet holds", async () => {
    const user = userEvent.setup();
    balance = 50_000_000n;
    renderTicket();

    await user.type(screen.getByLabelText(/Price per share/), "1");
    await user.type(screen.getByLabelText("Shares"), "60");

    expect(screen.getByRole("alert")).toHaveTextContent(`You have only 50 ${TOKEN_SYMBOL}`);
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();
  });

  it("does not hold a bid to a balance it has not read yet", async () => {
    const user = userEvent.setup();
    balance = 0n;
    balanceRead = false;
    renderTicket();

    await user.type(screen.getByLabelText(/Price per share/), "1");
    await user.type(screen.getByLabelText("Shares"), "60");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("asks for no USDC on the sell side", async () => {
    const user = userEvent.setup();
    balance = 0n;
    renderTicket();

    await user.click(screen.getByRole("tab", { name: "Sell" }));
    await user.type(screen.getByLabelText(/Price per share/), "1");
    await user.type(screen.getByLabelText("Shares"), "60");

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign ask" })).toBeEnabled();
  });

  /**
   * Price and size are each within the token's six decimals, but their product
   * is not: 0.001 × 0.0004 is 4e-7 USDC, which is zero in base units. The float
   * check `total > 0` passes while the signed struct carries usdcAmount = 0 —
   * an order that hands over shares for nothing, fillable by anyone.
   */
  it("refuses an order whose total rounds to zero in base units", async () => {
    const user = userEvent.setup();
    renderTicket();

    await user.type(screen.getByLabelText(/Price per share/), "0.001");
    await user.type(screen.getByLabelText("Shares"), "0.0004");

    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();
  });

  it("refuses an order whose size rounds to zero in base units", async () => {
    const user = userEvent.setup();
    renderTicket();

    await user.type(screen.getByLabelText(/Price per share/), "1000000");
    await user.type(screen.getByLabelText("Shares"), "0.0000004");

    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();
  });

  it("stays unsigned without a connected wallet", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    const user = userEvent.setup();
    renderTicket();

    await user.type(screen.getByLabelText(/Price per share/), "1.2");
    await user.type(screen.getByLabelText("Shares"), "100");

    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();
  });
});

/**
 * Orders here never fill each other: a bid at or above an ask only waits next to it.
 * Against the viewer's own ask that is a gift to whoever trades between the two, so the
 * ticket refuses it. Against someone else's, the ask can be bought right away instead.
 */
describe("OrderTicket crossing the book", () => {
  it("refuses a bid at or above the viewer's own ask", async () => {
    const user = userEvent.setup();
    renderTicket({ orders: [order({ side: "ask", price: 1.1, maker: WALLET })] });

    await user.type(screen.getByLabelText(/Price per share/), "200");
    await user.type(screen.getByLabelText("Shares"), "0.88");

    expect(screen.getByRole("alert")).toHaveTextContent("You already sell at 1.100. Bid lower, or cancel that ask first.");
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeDisabled();

    await user.clear(screen.getByLabelText(/Price per share/));
    await user.type(screen.getByLabelText(/Price per share/), "1.09");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("refuses an ask at or below the viewer's own bid", async () => {
    const user = userEvent.setup();
    renderTicket({ orders: [order({ side: "bid", price: 0.05, maker: WALLET })] });

    await user.click(screen.getByRole("tab", { name: "Sell" }));
    await user.type(screen.getByLabelText(/Price per share/), "0.05");
    await user.type(screen.getByLabelText("Shares"), "1");

    expect(screen.getByRole("alert")).toHaveTextContent("You already buy at 0.050. Ask higher, or cancel that bid first.");
    expect(screen.getByRole("button", { name: "Sign ask" })).toBeDisabled();
  });

  it("offers to buy someone else's ask instead of resting a bid at its price", async () => {
    const user = userEvent.setup();
    const onTake = vi.fn();
    const cheap = order({ side: "ask", price: 1.1 });
    renderTicket({ orders: [order({ side: "ask", price: 1.3 }), cheap], onTake });

    await user.type(screen.getByLabelText(/Price per share/), "1.5");

    expect(screen.getByRole("status")).toHaveTextContent("Someone already sells 2 shares at 1.100.");
    await user.click(screen.getByRole("button", { name: `Buy at 1.100 ${TOKEN_SYMBOL}` }));
    expect(onTake).toHaveBeenCalledWith(cheap);
  });

  it("offers to sell to someone else's bid instead of resting an ask at its price", async () => {
    const user = userEvent.setup();
    const onTake = vi.fn();
    const high = order({ side: "bid", price: 0.9 });
    renderTicket({ orders: [order({ side: "bid", price: 0.7 }), high], onTake });

    await user.click(screen.getByRole("tab", { name: "Sell" }));
    await user.type(screen.getByLabelText(/Price per share/), "0.8");

    expect(screen.getByRole("status")).toHaveTextContent("Someone already buys 2 shares at 0.900.");
    await user.click(screen.getByRole("button", { name: `Sell at 0.900 ${TOKEN_SYMBOL}` }));
    expect(onTake).toHaveBeenCalledWith(high);
  });

  it("counts one share as one share", async () => {
    const user = userEvent.setup();
    renderTicket({ orders: [order({ side: "ask", price: 1.1, remaining: 1 })] });

    await user.type(screen.getByLabelText(/Price per share/), "1.2");

    expect(screen.getByRole("status")).toHaveTextContent("Someone already sells 1 share at 1.100.");
  });

  // The other order may be stale or unfunded. Refusing would let anyone freeze one side of
  // the book with a single order at an absurd price.
  it("still lets the order rest after the offer", async () => {
    const user = userEvent.setup();
    renderTicket({ orders: [order({ side: "ask", price: 1.1 })] });

    await user.type(screen.getByLabelText(/Price per share/), "1.1");
    await user.type(screen.getByLabelText("Shares"), "1");

    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign bid" })).toBeEnabled();
  });

  it("says nothing while the price leaves the other side alone", async () => {
    const user = userEvent.setup();
    renderTicket({ orders: [order({ side: "ask", price: 1.1 }), order({ side: "bid", price: 0.9 })] });

    await user.type(screen.getByLabelText(/Price per share/), "1");

    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});

describe("OrderTicket price from the book", () => {
  it("takes the price chosen in the book and moves on to the size", async () => {
    const user = userEvent.setup();
    const { rerender } = renderTicket();
    await user.type(screen.getByLabelText(/Price per share/), "2");

    rerender(ticket({ pick: { price: 1.1 } }));

    expect(screen.getByLabelText(/Price per share/)).toHaveValue("1.1");
    expect(screen.getByLabelText("Shares")).toHaveFocus();
  });

  // Each choice is a new object: choosing the same price again, after editing it, works.
  it("takes the same price a second time", async () => {
    const user = userEvent.setup();
    const { rerender } = render(ticket({ pick: { price: 1.1 } }));
    await user.clear(screen.getByLabelText(/Price per share/));
    await user.type(screen.getByLabelText(/Price per share/), "3");

    rerender(ticket({ pick: { price: 1.1 } }));

    expect(screen.getByLabelText(/Price per share/)).toHaveValue("1.1");
  });

  it("keeps the side the ticket is on", () => {
    const { rerender } = renderTicket();

    rerender(ticket({ pick: { price: 0.05 } }));

    expect(screen.getByRole("tab", { name: "Buy" })).toHaveAttribute("aria-selected", "true");
  });
});

describe("OrderTicket signing", () => {
  /**
   * usdcAmount is the total for the whole order, not the unit price — the
   * contract multiplies nothing. A per-share value here would sell 100 shares
   * for 1.2 USDC instead of 120.
   */
  it("signs the total, not the unit price", async () => {
    const user = userEvent.setup();
    renderTicket({ cohortIndex: 2 });

    await placeOrder(user, { side: "Buy", price: "1.2", size: "100" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(signedOrder()).toMatchObject({
      maker: WALLET,
      isSell: false,
      cohortId: 2n,
      shareAmount: 100_000_000n,
      usdcAmount: 120_000_000n,
    });
  });

  it("marks the sell side on the struct", async () => {
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Sell", price: "2", size: "50" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(signedOrder()).toMatchObject({ isSell: true, usdcAmount: 100_000_000n });
  });

  it("sets a deadline one week out", async () => {
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1", size: "1" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    const issuedAt = Math.floor(new Date("2026-09-08T12:00:00.000Z").getTime() / 1000);
    expect(signedOrder().deadline).toBe(BigInt(issuedAt + 7 * 86_400));
  });

  it("publishes the signed order as decimal strings", async () => {
    const user = userEvent.setup();
    renderTicket({ cohortIndex: 3 });

    await placeOrder(user, { side: "Buy", price: "1.5", size: "10" });

    await waitFor(() => expect(submitOrder).toHaveBeenCalled());
    const [campaign, dto, signature] = submitOrder.mock.calls[0];
    expect(campaign).toBe(CAMPAIGN);
    expect(signature).toBe("0xsignature");
    expect(dto).toMatchObject({
      maker: WALLET,
      isSell: false,
      cohortId: "3",
      shareAmount: "10000000",
      usdcAmount: "15000000",
    });
  });

  it("clears the ticket once the order is resting", async () => {
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1.5", size: "10" });

    await waitFor(() => expect(screen.getByLabelText("Shares")).toHaveValue(""));
    expect(screen.getByLabelText(/Price per share/)).toHaveValue("");
  });
});

describe("OrderTicket preflight", () => {
  /**
   * A fill pulls USDC from the maker, so a bid without an allowance is a resting
   * order that reverts for whoever tries to take it. The approval is part of
   * placing the order, not of filling it.
   */
  it("approves the campaign before resting a bid", async () => {
    allowance = 0n;
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1", size: "100" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(approve).toHaveBeenCalledWith(CAMPAIGN, maxUint256);
    expect(approve.mock.invocationCallOrder[0]).toBeLessThan(
      signOrder.mock.invocationCallOrder[0]
    );
  });

  it("skips the approval when the allowance already covers the total", async () => {
    allowance = maxUint256;
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1", size: "100" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(approve).not.toHaveBeenCalled();
  });

  // fillOrder reverts with MakerNotSettled unless the maker's shares have been
  // materialised up to the head cohort.
  it("settles the maker before resting an ask", async () => {
    settledUpTo = 0n;
    const user = userEvent.setup();
    renderTicket({ currentCohort: 4 });

    await placeOrder(user, { side: "Sell", price: "1", size: "10" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(settleTo).toHaveBeenCalledWith(WALLET, 4n);
  });

  // fillOrder checks the maker's settlement for a bid as well. A bid from a wallet that
  // never deposited would otherwise rest in the book and fail for everyone who fills it.
  it("settles the maker before resting a bid too", async () => {
    settledUpTo = 0n;
    const user = userEvent.setup();
    renderTicket({ currentCohort: 4 });

    await placeOrder(user, { side: "Buy", price: "1", size: "10" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(settleTo).toHaveBeenCalledWith(WALLET, 4n);
    expect(settleTo.mock.invocationCallOrder[0]).toBeLessThan(signOrder.mock.invocationCallOrder[0]);
  });

  it("skips settlement when the maker is already at the head cohort", async () => {
    settledUpTo = 4n;
    const user = userEvent.setup();
    renderTicket({ currentCohort: 4 });

    await placeOrder(user, { side: "Sell", price: "1", size: "10" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(settleTo).not.toHaveBeenCalled();
  });

  it("never approves on the sell side", async () => {
    allowance = 0n;
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Sell", price: "1", size: "10" });

    await waitFor(() => expect(signOrder).toHaveBeenCalled());
    expect(approve).not.toHaveBeenCalled();
  });
});

describe("OrderTicket failure handling", () => {
  it("does not publish an order the user declined to sign", async () => {
    signOrder.mockRejectedValue(new Error("User rejected the request"));
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1", size: "10" });

    expect(await screen.findByText("Order not placed")).toBeInTheDocument();
    expect(screen.getByText("You declined it in your wallet.")).toBeInTheDocument();
    expect(submitOrder).not.toHaveBeenCalled();
  });

  /** The server may have the order and only its answer was lost. A second one would be filled too. */
  it("does not say that an order is not placed when the server did not answer", async () => {
    submitOrder.mockRejectedValue(new ApiError("timeout", "The server did not answer in time", 0));
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1", size: "10" });

    expect(await screen.findByText("The order may not be placed")).toBeInTheDocument();
    expect(screen.queryByText("Order not placed")).not.toBeInTheDocument();
  });

  it("keeps the ticket filled in when publishing fails", async () => {
    submitOrder.mockRejectedValue(new Error("Backend unavailable"));
    const user = userEvent.setup();
    renderTicket();

    await placeOrder(user, { side: "Buy", price: "1.5", size: "10" });

    expect(await screen.findByText("Order not placed")).toBeInTheDocument();
    expect(screen.getByLabelText("Shares")).toHaveValue("10");
  });
});
