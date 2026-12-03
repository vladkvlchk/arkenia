import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import FaucetPage from "./page";

const { faucet, waitForTransactionReceipt } = vi.hoisted(() => ({
  faucet: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

let eth: { value: bigint } | undefined;

vi.mock("@/lib/hooks/campaign", () => ({ useTokenActions: () => ({ faucet }) }));
vi.mock("@/shared/lib/mock-wallet", () => ({
  useWallet: () => ({ status: "connected", address: "0xd8A132B4E15A40C0A6DD9b5f2EBB0D5e1DC06AaE" }),
}));
vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
  useBalance: () => ({ data: eth }),
}));

async function request() {
  render(
    <ToastProvider>
      <FaucetPage />
    </ToastProvider>
  );
  await userEvent.setup().click(screen.getByRole("button", { name: /^Request/ }));
}

beforeEach(() => {
  vi.clearAllMocks();
  eth = { value: 1n };
  faucet.mockResolvedValue("0xfaucet");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", transactionHash: hash }));
});

describe("FaucetPage", () => {
  it("says that the money is there once the network has confirmed it", async () => {
    let mined = (_: unknown) => {};
    waitForTransactionReceipt.mockReturnValue(new Promise((resolve) => (mined = resolve)));
    await request();

    expect(screen.queryByText(/received/)).not.toBeInTheDocument();
    mined({ status: "success", transactionHash: "0xfaucet" });

    expect(await screen.findByText(/10.000 \w+ received/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "View transaction" })).toHaveAttribute(
      "href",
      expect.stringContaining("0xfaucet")
    );
  });

  /** The wallet's answer used to be shown as it came: fourteen lines of arguments and call data. */
  it("says that a declined request was cancelled, and nothing else", async () => {
    faucet.mockRejectedValue(
      Object.assign(new Error("User rejected the request.\n\nRequest Arguments:\n  chain: undefined (id: 84532)"), {
        cause: { code: 4001 },
      })
    );
    await request();

    expect(await screen.findByText("Faucet request cancelled")).toBeInTheDocument();
    expect(screen.getByText("You declined it in your wallet.")).toBeInTheDocument();
    expect(screen.queryByText(/Request Arguments/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Request/ })).toBeEnabled();
  });

  it("tells a wallet without ETH why it cannot pay the fee", () => {
    eth = { value: 0n };
    render(
      <ToastProvider>
        <FaucetPage />
      </ToastProvider>
    );
    expect(screen.getByText(/needs a little ETH/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Get test ETH" })).toBeInTheDocument();
  });

  it.each([["has ETH", { value: 1n }], ["has not been asked yet", undefined]])(
    "does not mention ETH when the wallet %s",
    (_, balance) => {
      eth = balance;
      render(
        <ToastProvider>
          <FaucetPage />
        </ToastProvider>
      );
      expect(screen.queryByText(/needs a little ETH/)).not.toBeInTheDocument();
    }
  );
});
