import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import { RefundTicket } from "./refund-ticket";

/** A refund is 1:1 and free of conditions, up to what still waits in the pool. That limit is known before anybody pays gas. */
const { refund, connect, waitForTransactionReceipt } = vi.hoisted(() => ({
  refund: vi.fn(),
  connect: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let status: WalletStatus;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status, connect }) }));
vi.mock("@/lib/hooks/campaign", () => ({ useCampaignActions: () => ({ refund }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
const dialog = () => within(screen.getByRole("dialog"));

async function review(amount: string, refundable?: number) {
  const user = userEvent.setup();
  render(<RefundTicket address={CAMPAIGN} campaignName="Aurora Compute" refundable={refundable} />, {
    wrapper: ToastProvider,
  });
  await user.type(screen.getByLabelText(`Refund ${TOKEN_SYMBOL}`), amount);
  await user.click(screen.getByRole("button", { name: "Refund" }));
  return user;
}

beforeEach(() => {
  vi.clearAllMocks();
  status = "connected";
  refund.mockResolvedValue("0xrefund");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("RefundTicket", () => {
  it.each([500, 0])("gives back no more than waits in the pool: %d", async (refundable) => {
    await review("500.01", refundable);

    expect(screen.getByRole("alert")).toHaveTextContent(`Your refundable balance is ${refundable} ${TOKEN_SYMBOL}`);
    expect(screen.getByRole("button", { name: "Refund" })).toBeDisabled();
  });

  it("asks for a wallet first, and claims nothing about its balance until then", async () => {
    status = "disconnected";
    await review("100");

    expect(connect).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText(/Refundable:/)).not.toBeInTheDocument();
  });

  // The contract knows the limit too. Money must not be out of reach because this page cannot read it.
  it("lets a refund through while the network does not say how much there is", async () => {
    const user = await review("100");
    expect(dialog().getByText("Refundable balance").parentElement).toHaveTextContent("Refundable balance—");
    await user.click(dialog().getByRole("button", { name: "Confirm refund" }));

    expect(refund).toHaveBeenCalledWith(100_000_000n);
  });

  it("sends the amount in base units", async () => {
    const user = await review("125.25", 500);
    expect(refund).not.toHaveBeenCalled();
    await user.click(dialog().getByRole("button", { name: "Confirm refund" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent(`125.25 ${TOKEN_SYMBOL} is back in your wallet`);
    expect(refund).toHaveBeenCalledWith(125_250_000n);
  });

  // The amount can be changed in the window too, past the check that opened it.
  it("holds to the limit in the window", async () => {
    const user = await review("100", 500);
    await user.type(dialog().getByLabelText("Amount to refund"), "0");

    expect(dialog().getByRole("alert")).toHaveTextContent("Your refundable balance is 500");
    expect(dialog().getByRole("button", { name: "Confirm refund" })).toBeDisabled();
    expect(dialog().getByText("You receive").parentElement).toHaveTextContent(`You receive0 ${TOKEN_SYMBOL}`);
  });

  it("keeps the amount when it is declined", async () => {
    refund.mockRejectedValue(new Error("User rejected the request"));
    const user = await review("125", 500);
    await user.click(dialog().getByRole("button", { name: "Confirm refund" }));

    expect(await screen.findByText("Refund cancelled")).toBeInTheDocument();
    expect(dialog().getByLabelText("Amount to refund")).toHaveValue("125");
  });
});
