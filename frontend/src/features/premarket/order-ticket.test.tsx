import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { ApiError } from "@/lib/api/client";
import { OrderTicket, type OrderTicketProps } from "./order-ticket";
import { CAMPAIGN, ME, order, round } from "./test-helpers";

/**
 * What is tested here is the order that gets signed, and what has to happen before the signature so that somebody can
 * fill it. Which orders are refused is tested with checkOrder.
 */
const { signOrder, submitOrder, approve, settleTo, useNeedsSettling, waitForTransactionReceipt } = vi.hoisted(() => ({
  signOrder: vi.fn(),
  submitOrder: vi.fn(),
  approve: vi.fn(),
  settleTo: vi.fn(),
  useNeedsSettling: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let allowance: bigint;
let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ signOrder }) }));
vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({ settleTo }),
  useTokenActions: () => ({ approve }),
  useToken: () => ({ allowance, balance: 1_000_000_000n }),
  useNeedsSettling,
}));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api: { submitOrder },
}));
vi.mock("@/lib/hooks/api", () => ({ useApiAccountOrders: () => ({ data: [] }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const rounds = [round(1), round(2, 500), round(3), round(4)];
const ticket = (props: Partial<OrderTicketProps> = {}) => (
  <OrderTicket
    campaign={CAMPAIGN}
    side="bid"
    round={rounds[1]}
    rounds={rounds}
    orders={[]}
    onTake={vi.fn()}
    {...props}
  />
);
const price = () => screen.getByLabelText("Price per share");
const shares = () => screen.getByLabelText("Shares");
const dialog = () => within(screen.getByRole("dialog"));

/** Fills in the ticket and opens the review. */
async function review(props: Partial<OrderTicketProps> = {}, [at, size] = ["1.2", "100"]) {
  const user = userEvent.setup();
  render(ticket(props), { wrapper: ToastProvider });
  await user.type(price(), at);
  await user.type(shares(), size);
  await user.click(screen.getByRole("button", { name: "Sign order" }));
  return user;
}

const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(dialog().getByRole("button", { name }));

async function place(props?: Partial<OrderTicketProps>, amounts?: [string, string]) {
  const user = await review(props, amounts);
  await press(user, "Sign order");
  await screen.findByRole("dialog", { name: "Done" });
  return user;
}

beforeEach(() => {
  // The clock gives the nonce and the deadline.
  vi.useFakeTimers({ shouldAdvanceTime: true, now: new Date("2026-09-08T12:00:00.000Z") });
  vi.clearAllMocks();
  allowance = maxUint256;
  useNeedsSettling.mockReturnValue(false);
  wallet = {
    status: "connected",
    address: ME,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
  signOrder.mockResolvedValue("0xsignature");
  submitOrder.mockResolvedValue({ id: "order-1" });
  approve.mockResolvedValue("0xapproval");
  settleTo.mockResolvedValue("0xsettled");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});
afterEach(() => vi.useRealTimers());

describe("OrderTicket", () => {
  it("asks for a wallet where there is none", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    await review();

    expect(wallet.connect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("fills in the most that can be sold", async () => {
    const user = userEvent.setup();
    render(ticket({ side: "ask", round: round(2, 9.999999) }), { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Max" }));

    expect(shares()).toHaveValue("9.999999");
  });

  it("says what is wrong, and does not go on", async () => {
    const user = userEvent.setup();
    render(ticket({ side: "ask", round: round(2, 5) }), { wrapper: ToastProvider });
    await user.type(price(), "1");
    await user.type(shares(), "6");

    expect(screen.getByRole("alert")).toHaveTextContent("You hold 5 shares in this round");
    expect(screen.getByRole("button", { name: "Sign order" })).toBeDisabled();
  });

  it.each([
    ["bid", "ask", "Someone already sells 1 share at 1.10", "Buy"],
    ["ask", "bid", "Someone already buys 1 share at 1.10", "Sell"],
  ] as const)("offers what can be had at once instead of a waiting %s", async (side, other, text, verb) => {
    const user = userEvent.setup();
    const onTake = vi.fn();
    const there = order({ side: other, price: 1.1, size: 1 });
    render(ticket({ side, orders: [there], onTake }), { wrapper: ToastProvider });

    await user.type(price(), "1.1");
    expect(screen.getByRole("status")).toHaveTextContent(text);
    await user.click(screen.getByRole("button", { name: `${verb} at 1.10 ${TOKEN_SYMBOL}` }));

    expect(onTake).toHaveBeenCalledWith(there);
  });

  // Each choice is a new object: the same price again, after it was edited, works too.
  it("takes a price from the book, as often as it is chosen, and goes on to the size", async () => {
    const { rerender } = render(ticket({ pick: { price: 1.1 } }), { wrapper: ToastProvider });
    expect(price()).toHaveValue("1.1");
    expect(shares()).toHaveFocus();

    await userEvent.type(price(), "5");
    rerender(ticket({ pick: { price: 1.1 } }));

    expect(price()).toHaveValue("1.1");
    expect(shares()).toHaveFocus();
  });
});

describe("OrderTicket signing", () => {
  /** The contract multiplies nothing. A price in the place of the total would sell 100 shares for 1.2 USDC. */
  it("signs the total and not the price of a share, for a day", async () => {
    await place();

    expect(signOrder).toHaveBeenCalledWith({
      maker: ME,
      isSell: false,
      cohortId: 2n,
      shareAmount: 100_000_000n,
      usdcAmount: 120_000_000n,
      nonce: expect.any(BigInt),
      deadline: expect.any(BigInt),
    });
    const { deadline } = signOrder.mock.calls[0][0];
    expect(new Date(Number(deadline) * 1000).toISOString()).toMatch(/^2026-09-09T12:00:/);
  });

  it("says in the order itself that it sells", async () => {
    await place({ side: "ask" }, ["2", "50"]);

    expect(signOrder.mock.calls[0][0]).toMatchObject({ isSell: true, usdcAmount: 100_000_000n });
  });

  it("publishes what was signed, as text, and is empty afterwards", async () => {
    const user = await place();

    const signed = signOrder.mock.calls[0][0];
    expect(submitOrder).toHaveBeenCalledWith(
      CAMPAIGN,
      {
        maker: ME,
        isSell: false,
        cohortId: "2",
        shareAmount: "100000000",
        usdcAmount: "120000000",
        nonce: signed.nonce.toString(),
        deadline: signed.deadline.toString(),
      },
      "0xsignature"
    );
    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent(
      `Your bid for 100 shares of round 2 at 1.20 ${TOKEN_SYMBOL} is in the order book. It expires in 24 hours.`
    );
    // It was a signature: there is no transaction to look at.
    expect(screen.queryByRole("link", { name: "View on BaseScan" })).not.toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(price()).toHaveValue("");
    expect(shares()).toHaveValue("");
  });
});

/** The creator decides what shares bring, and when. Whoever trades them should hear of it before the signature. */
describe("OrderTicket warnings", () => {
  it("tells a buyer that shares may bring nothing", async () => {
    await review();

    expect(screen.getByRole("dialog")).toHaveTextContent("Shares pay what the creator returns");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("The next profit goes to the buyer");
  });

  it("tells a seller that the creator may be the buyer, and knows more", async () => {
    await review({ side: "ask" });

    expect(screen.getByRole("dialog")).toHaveTextContent("The next profit goes to the buyer");
    expect(screen.getByRole("dialog")).toHaveTextContent("Only the creator knows when that will be");
  });
});

describe("OrderTicket steps before the signature", () => {
  const steps = () => dialog().queryAllByRole("listitem").map((li) => li.textContent);

  it("needs none for somebody who is ready", async () => {
    await review();

    expect(steps()).toEqual([]);
    expect(screen.getByRole("dialog")).toHaveTextContent("Signature only, no gas");
  });

  /** A fill takes the money of a bid from its maker. Without an approval the bid fails for everybody who fills it. */
  it("approves before a bid", async () => {
    allowance = 119_999_999n;
    const user = await review();
    expect(steps()).toEqual([`1. Approve ${TOKEN_SYMBOL}120 ${TOKEN_SYMBOL}`, "2. Sign order"]);

    await press(user, `Approve ${TOKEN_SYMBOL}`);
    await dialog().findByRole("button", { name: "Sign order" });

    expect(approve).toHaveBeenCalledWith(CAMPAIGN, 120_000_000n);
    expect(signOrder).not.toHaveBeenCalled();
  });

  it("does not approve before an ask: a sale takes shares, not money", async () => {
    allowance = 0n;
    await review({ side: "ask" });

    expect(steps()).toEqual([]);
  });

  /** The contract refuses a maker on either side whose shares are not written up to the round of the order. */
  it.each(["bid", "ask"] as const)("writes up the shares of the maker before a %s", async (side) => {
    useNeedsSettling.mockReturnValue(true);
    const user = await review({ side });
    expect(steps()).toEqual(["1. Update your position", "2. Sign order"]);
    expect(useNeedsSettling).toHaveBeenLastCalledWith(CAMPAIGN, ME, 2, rounds);

    await press(user, "Update your position");
    await dialog().findByRole("button", { name: "Sign order" });

    // All the way, although this order needs only round 2.
    expect(settleTo).toHaveBeenCalledWith(ME, 4n);
  });

  it("waits until it is known what there is to do", async () => {
    useNeedsSettling.mockReturnValue(undefined);
    await review();

    expect(dialog().getByRole("button", { name: "Sign order" })).toBeDisabled();
  });
});

describe("OrderTicket when it does not work", () => {
  it("publishes nothing that was not signed", async () => {
    signOrder.mockRejectedValue(new Error("User rejected the request"));
    const user = await review();
    await press(user, "Sign order");

    expect(await screen.findByText("Order cancelled")).toBeInTheDocument();
    expect(submitOrder).not.toHaveBeenCalled();
    expect(price()).toHaveValue("1.2");
  });

  /** The server may have the order, and only its answer was lost. A second one would be filled too. */
  it("does not offer to repeat an order that may have arrived", async () => {
    submitOrder.mockRejectedValue(new ApiError("timeout", "The server did not answer in time", 0));
    const user = await review();
    await press(user, "Sign order");

    expect(await screen.findByRole("dialog", { name: "Not confirmed yet" })).toHaveTextContent("we do not know if it arrived");
    expect(dialog().queryByRole("button", { name: "Try again" })).not.toBeInTheDocument();
  });

  it("keeps the amounts when the server refuses", async () => {
    submitOrder.mockRejectedValue(new ApiError("too_many_shares", "…", 422));
    const user = await review();
    await press(user, "Sign order");

    expect(await screen.findByRole("dialog", { name: "Order failed" })).toHaveTextContent("This round has fewer shares");
    await user.keyboard("{Escape}");
    expect(price()).toHaveValue("1.2");
    expect(shares()).toHaveValue("100");
  });
});
