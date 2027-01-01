import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { DepositTicket } from "./deposit-ticket";

/**
 * The value is in the sequence a deposit takes: an amount, a review, an approval if one is needed, the deposit.
 * And in what reaches the chain, which no look at the page would catch. What comes after the signature (waiting,
 * a refusal, a slow network) is the same for everything people sign, and tested with TransactionDialog.
 */
const { deposit, approve, waitForTransactionReceipt } = vi.hoisted(() => ({
  deposit: vi.fn(),
  approve: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let allowance: bigint;
let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({ deposit }),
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
  usePublicClient: () => ({ waitForTransactionReceipt, getTransaction: async () => ({}), call: async () => ({}) }),
}));

const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;

const ticket = (closed = false) => (
  <DepositTicket address={CAMPAIGN} campaignName="Aurora Compute" refundable={100} closed={closed} />
);
const field = () => screen.getByLabelText(`Deposit ${TOKEN_SYMBOL}`);
const dialog = () => within(screen.getByRole("dialog"));

/** Fills in the amount and opens the review. */
async function review(amount: string, view = render(ticket(), { wrapper: ToastProvider })) {
  const user = userEvent.setup();
  await user.type(field(), amount);
  await user.click(within(view.container).getByRole("button", { name: "Deposit" }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  allowance = maxUint256;
  wallet = {
    status: "connected",
    address: "0x1234567890abcdef1234567890abcdef12345678",
    tokenBalance: 1000,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
  deposit.mockResolvedValue("0xdeposit");
  approve.mockResolvedValue("0xapproval");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("DepositTicket before the review", () => {
  it("asks for a wallet where there is none", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined, tokenBalance: undefined };
    await review("250");

    expect(wallet.connect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("does nothing without an amount", async () => {
    render(ticket(), { wrapper: ToastProvider });
    expect(screen.getByRole("button", { name: "Deposit" })).toBeDisabled();

    await userEvent.type(field(), "0");
    expect(screen.getByRole("button", { name: "Deposit" })).toBeDisabled();
  });

  // The contract would revert on a transfer larger than the balance, after the person has already paid gas.
  it("blocks an amount above the balance, says why, and takes the whole of it", async () => {
    const user = userEvent.setup();
    render(ticket(), { wrapper: ToastProvider });

    await user.type(field(), "1000.01");
    expect(screen.getByRole("alert")).toHaveTextContent(`Exceeds your balance of 1 000 ${TOKEN_SYMBOL}`);
    expect(screen.getByRole("button", { name: "Deposit" })).toBeDisabled();

    await user.click(screen.getByRole("button", { name: "Max" }));
    expect(field()).toHaveValue("1000");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Deposit" })).toBeEnabled();
  });

  // Every deposit into a closed pool reverts for good. A field there would lead people to pay for that.
  it("takes no amount once the pool is closed, and says where people's money is", () => {
    render(ticket(true), { wrapper: ToastProvider });

    expect(screen.getByRole("heading", { name: "This campaign is closed" })).toBeInTheDocument();
    expect(screen.getByText(/Money you already have there is still yours/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("DepositTicket review", () => {
  // The window is there so that nothing is signed on a single click.
  it("signs nothing, and says what is about to happen", async () => {
    await review("250.5");

    expect(screen.getByRole("dialog", { name: "Deposit" })).toHaveTextContent("Aurora Compute");
    expect(dialog().getByText(/^250.50/)).toBeInTheDocument();
    // With the 100 that are there already.
    expect(dialog().getByText(/^350.50/)).toBeInTheDocument();
    expect(deposit).not.toHaveBeenCalled();
    expect(approve).not.toHaveBeenCalled();
  });

  // The contract lets the creator take the pool at any moment, and asks for nothing back.
  it("says whose hands the money will be in", async () => {
    await review("250");

    expect(screen.getByRole("dialog")).toHaveTextContent("You can take it back 1:1 until then");
    expect(screen.getByRole("dialog")).toHaveTextContent("Nothing obliges them to pay anything back");
  });

  // The conversion is the one place where a slip costs a factor of a million.
  it("sends the amount in base units, and is empty again afterwards", async () => {
    const user = await review("250.5");
    await user.click(dialog().getByRole("button", { name: "Confirm deposit" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent(`250.5 ${TOKEN_SYMBOL} is in the pool`);
    expect(deposit).toHaveBeenCalledWith(250_500_000n);
    expect(approve).not.toHaveBeenCalled();
    await user.keyboard("{Escape}");
    expect(field()).toHaveValue("");
  });

  it("approves first where the campaign may not take that much yet", async () => {
    allowance = 249_999_999n;
    const user = await review("250");
    approve.mockImplementation(async () => {
      allowance = maxUint256;
      return "0xapproval";
    });

    await user.click(dialog().getByRole("button", { name: `Approve ${TOKEN_SYMBOL}` }));
    const confirm = await dialog().findByRole("button", { name: "Confirm deposit" });
    expect(approve).toHaveBeenCalledWith(CAMPAIGN, 250_000_000n);
    expect(waitForTransactionReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash: "0xapproval" }));
    // Each request to the wallet follows a press of its own.
    expect(deposit).not.toHaveBeenCalled();

    await user.click(confirm);
    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(deposit).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["deposit", "Confirm deposit", "Deposit cancelled"],
    ["approval", `Approve ${TOKEN_SYMBOL}`, "Approval cancelled"],
  ])("keeps the amount when the %s is declined", async (what, button, notice) => {
    if (what === "approval") allowance = 0n;
    deposit.mockRejectedValue(new Error("User rejected the request"));
    approve.mockRejectedValue(new Error("User rejected the request"));
    const user = await review("250");
    await user.click(dialog().getByRole("button", { name: button }));

    expect(await screen.findByText(notice)).toBeInTheDocument();
    expect(deposit).toHaveBeenCalledTimes(what === "approval" ? 0 : 1);
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    expect(field()).toHaveValue("250");
  });
});

/** The creator can do that at any moment, and the page hears of it within seconds. */
describe("DepositTicket while the pool is being closed", () => {
  it("does not let the deposit through any more", async () => {
    const view = render(ticket(), { wrapper: ToastProvider });
    await review("250", view);

    view.rerender(ticket(true));

    expect(screen.getByRole("dialog", { name: "Deposit" })).toHaveTextContent("Your money is still in your wallet.");
    expect(dialog().getByRole("button", { name: "Confirm deposit" })).toBeDisabled();
  });

  it("still tells what became of a deposit that was sent before", async () => {
    let mined = (_: unknown) => {};
    waitForTransactionReceipt.mockReturnValue(new Promise((resolve) => (mined = resolve)));
    const view = render(ticket(), { wrapper: ToastProvider });
    const user = await review("250", view);
    await user.click(dialog().getByRole("button", { name: "Confirm deposit" }));

    view.rerender(ticket(true));
    expect(screen.getByRole("dialog", { name: "Transaction pending" })).toBeInTheDocument();
    mined({ status: "reverted", transactionHash: "0xdeposit" });

    expect(await screen.findByRole("dialog", { name: "Transaction failed" })).toBeInTheDocument();
  });
});
