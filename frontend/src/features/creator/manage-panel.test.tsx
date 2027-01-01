import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { Campaign } from "@/entities/campaign";
import { ManagePanel } from "./manage-panel";

/**
 * Two of these actions move other people's money. Sending it to work ends every right to a refund, and returning
 * profit pays people out. Neither can be undone, so the tests cover the limits, and which call to the contract
 * each one becomes.
 */
const { withdraw, returnFunds, returnFundsToAll, approve, waitForTransactionReceipt } = vi.hoisted(() => ({
  withdraw: vi.fn(),
  returnFunds: vi.fn(),
  returnFundsToAll: vi.fn(),
  approve: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let allowance: bigint;
/** How many the server counts, or nothing from a server that does not. */
let inPool: number | undefined;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: "connected", address: "0x1", tokenBalance: 5000 }) }));
vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({ withdraw, returnFunds, returnFundsToAll, closePool: vi.fn() }),
  useTokenActions: () => ({ approve }),
  useToken: () => ({ allowance }),
}));
vi.mock("@/lib/hooks/api", () => ({
  useApiAccountOrders: () => ({ data: [] }),
  useApiHolders: () => ({ data: inPool === undefined ? undefined : { inPool } }),
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const ADDRESS = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;

const campaign: Campaign = {
  address: ADDRESS,
  name: "Aurora Compute",
  description: "",
  creator: { address: "0x9999999999999999999999999999999999999999" },
  status: "returning",
  poolClosed: false,
  poolBalance: 1000,
  totalDeposited: 1400,
  totalWithdrawn: 400,
  totalReturned: 60,
  cohortCount: 2,
  believers: 12,
  createdAt: "2026-03-12T10:00:00.000Z",
};

const dialog = () => within(screen.getByRole("dialog"));

async function openPanel(tab?: string, change: Partial<Campaign> = {}) {
  const user = userEvent.setup();
  render(<ManagePanel campaign={{ ...campaign, ...change }} />, { wrapper: ToastProvider });
  if (tab) await user.click(screen.getByRole("tab", { name: tab }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  allowance = maxUint256;
  inPool = 48;
  withdraw.mockResolvedValue("0xsent");
  returnFunds.mockResolvedValue("0xreturn");
  returnFundsToAll.mockResolvedValue("0xreturnall");
  approve.mockResolvedValue("0xapproval");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("ManagePanel, sending to work", () => {
  const field = () => screen.getByLabelText(`Send ${TOKEN_SYMBOL} to work`);

  it("sends no more than the pool holds", async () => {
    const user = await openPanel();
    await user.type(field(), "1000.01");

    expect(screen.getByRole("alert")).toHaveTextContent(`The pool holds 1 000 ${TOKEN_SYMBOL}`);
    expect(screen.getByRole("button", { name: "Send to work" })).toBeDisabled();
  });

  // The contract refuses less than 0.01% of the pool, after the fee is paid.
  it.each([
    [1000, "0.09", "0.10", "0.1"],
    // 4.500055, and an amount that is shown has to be one that works.
    [45_000.55, "4.5", "4.51", "4.51"],
  ])("sends no dust out of a pool of %s", async (poolBalance, tooLittle, least, enough) => {
    const user = await openPanel(undefined, { poolBalance });
    await user.type(field(), tooLittle);
    expect(screen.getByRole("alert")).toHaveTextContent(`The least is ${least} ${TOKEN_SYMBOL}, 0.01% of the pool`);
    expect(screen.getByRole("button", { name: "Send to work" })).toBeDisabled();

    await user.clear(field());
    await user.type(field(), enough);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Send to work" })).toBeEnabled();
  });

  it("asks to understand what investors lose, each time anew", async () => {
    const user = await openPanel();
    await user.type(field(), "400");
    await user.click(screen.getByRole("button", { name: "Send to work" }));

    // Two rounds exist, so this one is the third.
    expect(screen.getByRole("dialog")).toHaveTextContent("They get shares of round 3 instead");
    expect(dialog().getByRole("button", { name: "Send to work" })).toBeDisabled();
    await user.click(dialog().getByRole("checkbox"));
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Send to work" }));

    expect(dialog().getByRole("checkbox")).not.toBeChecked();
    expect(withdraw).not.toHaveBeenCalled();
  });

  it("says whose money it is, as far as the server knows", async () => {
    const user = await openPanel();
    await user.type(field(), "400");
    await user.click(screen.getByRole("button", { name: "Send to work" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Investors affected48");
  });

  it("does not count them itself when the server does not", async () => {
    inPool = undefined;
    const user = await openPanel();
    await user.type(field(), "400");
    await user.click(screen.getByRole("button", { name: "Send to work" }));
    expect(screen.getByRole("dialog")).not.toHaveTextContent("Investors affected");
  });

  it("sends the amount in base units", async () => {
    const user = await openPanel();
    await user.type(field(), "400.5");
    await user.click(screen.getByRole("button", { name: "Send to work" }));
    await user.click(dialog().getByRole("checkbox"));
    await user.click(dialog().getByRole("button", { name: "Send to work" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("investors have shares of round 3");
    expect(withdraw).toHaveBeenCalledWith(400_500_000n);
  });
});

/**
 * To all rounds, or to one: two functions of the contract, and the wrong one pays the wrong people.
 */
describe("ManagePanel, returning profit", () => {
  const field = () => screen.getByLabelText(`Return ${TOKEN_SYMBOL}`);
  const review = (user: ReturnType<typeof userEvent.setup>) =>
    user.click(screen.getByRole("button", { name: "Return funds" }));

  it("has nobody to pay before money was sent to work", async () => {
    await openPanel("Return funds", { cohortCount: 0 });

    expect(screen.getByText(/There is none yet: send money to work first/)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
  });

  it("pays all rounds unless one is chosen", async () => {
    const user = await openPanel("Return funds");
    await user.type(field(), "60");
    await review(user);
    expect(screen.getByRole("dialog")).toHaveTextContent("Holders of all rounds get profit");
    expect(screen.getByRole("dialog")).toHaveTextContent("A share of the newest round gets as much as a share of the first");
    await user.click(dialog().getByRole("button", { name: "Return profit" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("for the holders of all rounds");
    expect(returnFundsToAll).toHaveBeenCalledWith(60_000_000n);
    expect(returnFunds).not.toHaveBeenCalled();
  });

  it("pays the chosen round, and names it before and after", async () => {
    const user = await openPanel("Return funds");
    await user.type(field(), "25");
    await user.click(screen.getByRole("combobox", { name: "Round" }));
    await user.click(screen.getByRole("option", { name: "Round 1" }));
    await review(user);
    expect(screen.getByRole("dialog")).toHaveTextContent("Holders of round 1 get profit");
    expect(screen.getByRole("dialog")).not.toHaveTextContent("A share of the newest round");
    await user.click(dialog().getByRole("button", { name: "Return profit" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("for the holders of round 1");
    expect(returnFunds).toHaveBeenCalledWith(25_000_000n, 1n);
    expect(returnFundsToAll).not.toHaveBeenCalled();
  });

  // The money comes from the creator's own wallet, as a deposit does from an investor's.
  it("approves first where the campaign may not take that much yet", async () => {
    allowance = 0n;
    const user = await openPanel("Return funds");
    await user.type(field(), "60");
    await review(user);

    await user.click(dialog().getByRole("button", { name: `Approve ${TOKEN_SYMBOL}` }));
    await user.click(await dialog().findByRole("button", { name: "Return profit" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(approve).toHaveBeenCalledWith(ADDRESS, 60_000_000n);
    expect(approve.mock.invocationCallOrder[0]).toBeLessThan(returnFundsToAll.mock.invocationCallOrder[0]);
  });

  it("returns no more than the wallet has", async () => {
    const user = await openPanel("Return funds");
    await user.type(field(), "5000.5");

    expect(screen.getByRole("alert")).toHaveTextContent(`Exceeds your balance of 5 000 ${TOKEN_SYMBOL}`);
    expect(screen.getByRole("button", { name: "Return funds" })).toBeDisabled();
  });

  it("is empty after a return, and as it was after a declined one", async () => {
    returnFundsToAll.mockRejectedValueOnce(new Error("User rejected the request"));
    const user = await openPanel("Return funds");
    await user.type(field(), "60");
    await review(user);

    await user.click(dialog().getByRole("button", { name: "Return profit" }));
    expect(await screen.findByText("Return cancelled")).toBeInTheDocument();
    expect(dialog().getByLabelText("Amount")).toHaveValue("60");

    await user.click(dialog().getByRole("button", { name: "Return profit" }));
    await screen.findByRole("dialog", { name: "Done" });
    await user.keyboard("{Escape}");
    expect(field()).toHaveValue("");
  });
});
