import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { UserRejectedRequestError } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { ClosePool } from "./close-pool";

/**
 * Closing the pool can never be undone: no believer can deposit into the campaign again, the creator
 * included. So one stray click must not send it, the button must not tempt anyone the contract
 * would refuse, and a closed pool must say so instead of offering the action again.
 */
const { closePool, invalidateQueries, waitForTransactionReceipt } = vi.hoisted(() => ({
  closePool: vi.fn(),
  invalidateQueries: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

vi.mock("@/lib/hooks/campaign", () => ({ useCampaignActions: () => ({ closePool }) }));

vi.mock("@tanstack/react-query", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries }),
}));

vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const ADDRESS = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;

function renderClosePool(props: Partial<React.ComponentProps<typeof ClosePool>> = {}) {
  return render(
    <ToastProvider>
      <ClosePool address={ADDRESS} closed={false} isCreator {...props} />
    </ToastProvider>
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  closePool.mockResolvedValue("0xclose");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", transactionHash: hash }));
});

describe("ClosePool", () => {
  it("asks first, says it is for good, and sends nothing on cancel", async () => {
    const user = userEvent.setup();
    renderClosePool();

    await user.click(screen.getByRole("button", { name: "Close pool" }));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Close the pool for good?");
    expect(dialog).toHaveTextContent("This cannot be undone.");
    expect(dialog).toHaveTextContent("Believers can take back what is still in the pool.");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(closePool).not.toHaveBeenCalled();
  });

  it("closes the pool once the creator confirms, then refreshes what the page shows", async () => {
    const user = userEvent.setup();
    renderClosePool();

    await user.click(screen.getByRole("button", { name: "Close pool" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Close pool" }));

    await waitFor(() => expect(closePool).toHaveBeenCalledTimes(1));
    expect(waitForTransactionReceipt).toHaveBeenCalledWith(expect.objectContaining({ hash: "0xclose" }));
    expect(await screen.findByText("Pool closed")).toBeInTheDocument();
    expect(invalidateQueries).toHaveBeenCalled();
  });

  // The contract refuses anyone else, and a button that always fails costs them gas.
  it("cannot be used by anyone but the creator", () => {
    renderClosePool({ isCreator: false });

    expect(screen.getByRole("button", { name: "Close pool" })).toBeDisabled();
  });

  it("shows a closed pool as closed, with nothing left to press", () => {
    renderClosePool({ closed: true });

    expect(screen.getByText("Pool closed")).toBeInTheDocument();
    expect(screen.getByText(/cannot open again/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Close pool" })).not.toBeInTheDocument();
  });

  it("stays open, and says so calmly, when the creator declines in the wallet", async () => {
    closePool.mockRejectedValue(new UserRejectedRequestError(new Error("denied")));
    const user = userEvent.setup();
    renderClosePool();

    await user.click(screen.getByRole("button", { name: "Close pool" }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Close pool" }));

    expect(await screen.findByText("Closing the pool cancelled")).toBeInTheDocument();
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(invalidateQueries).not.toHaveBeenCalled();
  });
});
