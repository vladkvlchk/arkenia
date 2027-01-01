import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { useTakeOrder } from "./take-order";
import { CAMPAIGN, order, OTHER } from "./test-helpers";

/**
 * The contract recovers the maker from the exact fields that were signed. One value that is rebuilt wrongly turns
 * every purchase into a transaction that is refused, and paid for.
 */
const { fillOrder, approve, waitForTransactionReceipt } = vi.hoisted(() => ({
  fillOrder: vi.fn(),
  approve: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let allowance: bigint;
let tokenBalance: number | undefined;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: "connected", address: "0x1", tokenBalance }) }));
vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ fillOrder }) }));
vi.mock("@/lib/hooks/campaign", () => ({
  useTokenActions: () => ({ approve }),
  useToken: () => ({ allowance }),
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

const onTaken = vi.fn();

/** A page with a list of orders, and the one window beside it. */
function Orders({ orders, yourShares }: { orders: ApiOrder[]; yourShares: number }) {
  const { take, dialog } = useTakeOrder({ campaign: CAMPAIGN, yourShares, onTaken });
  return (
    <>
      {orders.map((o) => (
        <button key={o.id} type="button" onClick={() => take(o)}>
          Take {o.id}
        </button>
      ))}
      {dialog}
    </>
  );
}

const dialog = () => within(screen.getByRole("dialog"));
const shares = () => dialog().getByLabelText("Shares");
/** What the last line says that will be paid or received. */
const total = () => dialog().getByText(/^You (pay|receive)$/).parentElement!.textContent;

async function take(chosen: ApiOrder, amount?: string, yourShares = 500) {
  const user = userEvent.setup();
  render(<Orders orders={[chosen]} yourShares={yourShares} />, { wrapper: ToastProvider });
  await user.click(screen.getByRole("button", { name: `Take ${chosen.id}` }));
  if (amount) await user.type(shares(), amount);
  return user;
}

const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(dialog().getByRole("button", { name }));

beforeEach(() => {
  vi.clearAllMocks();
  allowance = maxUint256;
  tokenBalance = 1000;
  fillOrder.mockResolvedValue("0xfilled");
  approve.mockResolvedValue("0xapproval");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

/** The same that the maker of an order hears before the signature. Here the trade is done at once. */
describe("taking an order, what to know before", () => {
  it.each([
    ["buyer", order(), "Shares pay what the creator returns"],
    ["seller", order({ side: "bid" }), "The next profit goes to the buyer"],
  ])("warns the %s", async (_, chosen, warning) => {
    await take(chosen);

    expect(screen.getByRole("dialog")).toHaveTextContent(warning);
    expect(screen.getByRole("dialog")).toHaveTextContent("The order is not reserved for you");
  });
});

describe("taking an order, how much", () => {
  it.each([
    ["to buy, what is left in it", order({ remaining: 40 }), "50", "Only 40 shares remain in this order"],
    ["to buy, the last share", order({ remaining: 1 }), "2", "Only 1 share remains in this order"],
    ["to sell, what is still wanted", order({ side: "bid", remaining: 20 }), "25", "Only 20 shares remain in this order"],
    ["to sell, what the viewer holds", order({ side: "bid" }), "50", "You hold 30 shares in this round"],
  ])("is limited: %s", async (_, chosen, amount, message) => {
    await take(chosen, amount, 30);

    expect(dialog().getByRole("alert")).toHaveTextContent(message);
    expect(dialog().getByRole("button", { name: /^(Buy|Sell) shares$/ })).toBeDisabled();
  });

  it("is limited by the money in the wallet", async () => {
    tokenBalance = 14.99;
    const user = await take(order(), "10");
    expect(dialog().getByRole("alert")).toHaveTextContent(`You have only 14.99 ${TOKEN_SYMBOL}`);

    await press(user, "Max");
    // 14.99 at 1.5 each.
    expect(shares()).toHaveValue("9.993333");
    expect(dialog().queryByRole("alert")).not.toBeInTheDocument();
  });

  // Rounded to two decimals 9.999999 would read 10: more than the viewer can sell.
  it("offers every last fraction of what the viewer holds", async () => {
    const user = await take(order({ side: "bid" }), undefined, 9.999999);
    await press(user, "Max");

    expect(shares()).toHaveValue("9.999999");
  });

  // The contract counts whole millionths: who buys pays the last fraction of one, who sells goes without it.
  it("shows the cost as the contract counts it", async () => {
    const third = { size: 3, price: 1 / 3, fill: { ...order().fill, order: { ...order().fill.order, shareAmount: "3000000", usdcAmount: "1000000" } } };
    allowance = 333_333n;
    await take(order({ ...third, side: "ask" }), "1");

    expect(total()).toBe(`You pay0.33 ${TOKEN_SYMBOL}`);
    // It is 0.333334: one millionth more than the campaign may take.
    expect(dialog().getByRole("button", { name: `Approve ${TOKEN_SYMBOL}` })).toBeInTheDocument();
  });
});

describe("taking an order", () => {
  it("hands over exactly what the maker signed, and the part that is taken", async () => {
    const user = await take(order(), "10");
    expect(total()).toBe(`You pay15 ${TOKEN_SYMBOL}`);
    expect(fillOrder).not.toHaveBeenCalled();
    await press(user, "Buy shares");

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("10 shares of round 2 are yours now.");
    expect(fillOrder).toHaveBeenCalledWith(
      {
        maker: OTHER,
        isSell: true,
        cohortId: 2n,
        shareAmount: 100_000_000n,
        usdcAmount: 150_000_000n,
        nonce: 42n,
        deadline: 1_788_000_000n,
        accRay: 0n,
      },
      "0xsignature",
      10_000_000n
    );
    expect(onTaken).toHaveBeenCalledWith("ask-1.5", 10);
  });

  it("approves first where the campaign may not take that much yet", async () => {
    allowance = 14_999_999n;
    const user = await take(order(), "10");
    await press(user, `Approve ${TOKEN_SYMBOL}`);
    await press(user, "Buy shares");

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(approve).toHaveBeenCalledWith(CAMPAIGN, 15_000_000n);
    expect(approve.mock.invocationCallOrder[0]).toBeLessThan(fillOrder.mock.invocationCallOrder[0]);
  });

  // The approval was for exactly 15. Without another one the purchase would fail, with the fee paid.
  it("approves again when the amount grows after the approval", async () => {
    allowance = 0n;
    const user = await take(order(), "10");
    approve.mockImplementation(async (_, amount) => {
      allowance = amount;
      return "0xapproval";
    });
    await press(user, `Approve ${TOKEN_SYMBOL}`);
    expect(await dialog().findByRole("button", { name: "Buy shares" })).toBeEnabled();

    await user.clear(shares());
    await user.type(shares(), "20");
    await press(user, `Approve ${TOKEN_SYMBOL}`);
    await press(user, "Buy shares");

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(approve.mock.calls.map(([, amount]) => amount)).toEqual([15_000_000n, 30_000_000n]);
  });

  // A sale takes shares. An approval would be a signature for nothing.
  it("never approves to sell", async () => {
    allowance = 0n;
    tokenBalance = 0;
    const user = await take(order({ side: "bid" }), "10");
    expect(total()).toBe(`You receive15 ${TOKEN_SYMBOL}`);
    await press(user, "Sell shares");

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(approve).not.toHaveBeenCalled();
  });

  it("explains when somebody was faster, and takes nothing off the list", async () => {
    fillOrder.mockRejectedValue(Object.assign(new Error("dump"), { data: { errorName: "Overfill" } }));
    const user = await take(order(), "10");
    await press(user, "Buy shares");

    expect(await screen.findByRole("dialog", { name: "Transaction failed" })).toHaveTextContent("Somebody was faster.");
    expect(onTaken).not.toHaveBeenCalled();
    await press(user, "Try again");
    expect(shares()).toHaveValue("10");
  });
});

describe("taking one order after another", () => {
  // The amount was meant for the price of the first.
  it.each([
    ["another", "Take ask-2"],
    ["the same", "Take ask-1.5"],
  ])("starts from an empty amount: %s", async (_, next) => {
    const user = userEvent.setup();
    render(<Orders orders={[order(), order({ price: 2 })]} yourShares={500} />, { wrapper: ToastProvider });
    await user.click(screen.getByRole("button", { name: "Take ask-1.5" }));
    await user.type(shares(), "10");
    await press(user, "Buy shares");
    await screen.findByRole("dialog", { name: "Done" });
    await user.keyboard("{Escape}");

    await user.click(screen.getByRole("button", { name: next }));

    expect(shares()).toHaveValue("");
  });
});
