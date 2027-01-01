import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { CloseDeposits } from "./close-deposits";

/**
 * Closing can never be undone: nobody can deposit into the campaign again, the creator included. So one stray click
 * must not send it, and a closed campaign must say so instead of offering it once more.
 */
const { closePool, waitForTransactionReceipt } = vi.hoisted(() => ({
  closePool: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: "connected" }) }));
vi.mock("@/lib/hooks/campaign", () => ({ useCampaignActions: () => ({ closePool }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
const part = (closed: boolean) => <CloseDeposits address={CAMPAIGN} campaignName="Aurora Compute" closed={closed} />;
const dialog = () => within(screen.getByRole("dialog"));

async function openIt() {
  const user = userEvent.setup();
  const view = render(part(false), { wrapper: ToastProvider });
  await user.click(screen.getByRole("button", { name: "Close deposits" }));
  return { user, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  closePool.mockResolvedValue("0xclose");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("CloseDeposits", () => {
  it("says that it is for good, and does nothing until that is understood", async () => {
    const { user } = await openIt();
    expect(screen.getByRole("dialog")).toHaveTextContent("This can't be undone");
    expect(dialog().getByRole("button", { name: "Close deposits" })).toBeDisabled();

    await user.click(dialog().getByRole("checkbox"));
    expect(dialog().getByRole("button", { name: "Close deposits" })).toBeEnabled();

    // What was understood once is asked again the next time.
    await user.click(dialog().getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Close deposits" }));
    expect(dialog().getByRole("checkbox")).not.toBeChecked();
    expect(closePool).not.toHaveBeenCalled();
  });

  it("closes them, and says so even though the button has gone", async () => {
    const { user, rerender } = await openIt();
    await user.click(dialog().getByRole("checkbox"));
    await user.click(dialog().getByRole("button", { name: "Close deposits" }));
    await screen.findByRole("dialog", { name: "Done" });

    rerender(part(true));

    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent("takes no new deposits any more");
    expect(closePool).toHaveBeenCalledTimes(1);
  });

  it("offers nothing once they are closed", () => {
    render(part(true), { wrapper: ToastProvider });

    expect(screen.getByText(/Deposits are closed for good/)).toBeInTheDocument();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("leaves them open when it is declined", async () => {
    closePool.mockRejectedValue(new Error("User rejected the request"));
    const { user } = await openIt();
    await user.click(dialog().getByRole("checkbox"));
    await user.click(dialog().getByRole("button", { name: "Close deposits" }));

    expect(await screen.findByText("Closing deposits cancelled")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Close deposits?" })).toBeInTheDocument();
  });
});
