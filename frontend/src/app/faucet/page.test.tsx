import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { WalletView } from "@/shared/lib/mock-wallet";
import FaucetPage from "./page";

const { faucet, waitForTransactionReceipt } = vi.hoisted(() => ({
  faucet: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

let wallet: WalletView;
let eth: { value: bigint } | undefined;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("@/lib/hooks/campaign", () => ({ useTokenActions: () => ({ faucet }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
  useBalance: () => ({ data: eth }),
}));

const page = () => render(<FaucetPage />, { wrapper: ToastProvider });
const get = () => screen.getByRole("button", { name: /^Get 10.000 \w+$/ });

beforeEach(() => {
  vi.clearAllMocks();
  wallet = {
    status: "connected",
    address: "0xd8A132B4E15A40C0A6DD9b5f2EBB0D5e1DC06AaE",
    tokenBalance: 0,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
  eth = { value: 1n };
  faucet.mockResolvedValue("0xfaucet");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("FaucetPage", () => {
  it("says that the money is there once the network has confirmed it", async () => {
    let mined = (_: unknown) => {};
    waitForTransactionReceipt.mockReturnValue(new Promise((resolve) => (mined = resolve)));
    page();
    await userEvent.click(get());

    expect(await screen.findByRole("dialog", { name: "Transaction pending" })).toBeInTheDocument();
    mined({ status: "success", logs: [], transactionHash: "0xfaucet" });

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent(/10.000 \w+ are in your wallet\./);
    expect(screen.getByRole("link", { name: /BaseScan/ })).toHaveAttribute("href", expect.stringContaining("0xfaucet"));
  });

  /** The wallet's answer used to be shown as it came: fourteen lines of arguments and call data. */
  it("says that a declined request was cancelled, and nothing else", async () => {
    faucet.mockRejectedValue(
      Object.assign(new Error("User rejected the request.\n\nRequest Arguments:\n  chain: undefined (id: 84532)"), {
        cause: { code: 4001 },
      })
    );
    page();
    await userEvent.click(get());

    expect(await screen.findByText("Request for test USDC cancelled")).toBeInTheDocument();
    expect(screen.getByText("You declined it in your wallet.")).toBeInTheDocument();
    expect(screen.queryByText(/Request Arguments/)).not.toBeInTheDocument();
    expect(get()).toBeEnabled();
  });

  it("offers what is needed first, to a wallet that is not connected or on another network", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined, tokenBalance: undefined };
    const { rerender } = page();
    await userEvent.click(screen.getByRole("button", { name: "Connect wallet" }));
    expect(wallet.connect).toHaveBeenCalledTimes(1);

    wallet = { ...wallet, status: "wrong-network" };
    rerender(<FaucetPage />);
    await userEvent.click(screen.getByRole("button", { name: /^Switch to/ }));
    expect(wallet.switchNetwork).toHaveBeenCalledTimes(1);
    expect(faucet).not.toHaveBeenCalled();
  });

  it("tells a wallet without ETH why it cannot pay the fee", () => {
    eth = { value: 0n };
    page();

    expect(screen.getByText(/needs a little ETH/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get test ETH" })).toBeInTheDocument();
  });

  it.each([["has ETH", { value: 1n }], ["has not been asked yet", undefined]])(
    "does not mention ETH when the wallet %s",
    (_, balance) => {
      eth = balance;
      page();

      expect(screen.queryByText(/needs a little ETH/)).not.toBeInTheDocument();
    }
  );
});
