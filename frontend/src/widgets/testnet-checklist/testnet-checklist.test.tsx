import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { TestnetChecklist } from "./testnet-checklist";

/**
 * It lies over the page, so it has to know when it is not wanted: on the real network, on the landing, and for
 * everybody who has made a deposit or has closed it.
 */
const network = vi.hoisted(() => ({ isTestnet: true }));
let wallet: WalletView;
let positions: { data?: { positions: unknown[] }; isLoading: boolean };
let path: string;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("@/lib/hooks/api", () => ({ useApiAccountPositions: () => positions }));
vi.mock("@/lib/hooks/campaign", () => ({ useTokenActions: () => ({ faucet: vi.fn() }) }));
vi.mock("@/shared/config", async (original) => ({
  ...(await original<typeof import("@/shared/config")>()),
  get IS_TESTNET() {
    return network.isTestnet;
  },
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
  useBalance: () => ({ data: undefined }),
}));

const visit = () => render(<TestnetChecklist />, { wrapper: ToastProvider });
/** The card. A browser shows it on a wide screen, and the button that opens the same steps on a phone. */
const list = () => screen.queryByRole("complementary", { name: "Get started on testnet" });
const button = (done: number) => screen.queryByRole("button", { name: `Get started on testnet: ${done} of 3 steps done` });
const sheet = () => screen.queryByRole("dialog", { name: "Get started on testnet" });
const items = () => within(list()!).getAllByRole("listitem").map((li) => li.textContent);

beforeEach(() => {
  localStorage.clear();
  path = "/campaigns";
  network.isTestnet = true;
  positions = { data: { positions: [] }, isLoading: false };
  wallet = {
    status: "connected",
    address: "0x1234567890abcdef1234567890abcdef12345678",
    tokenBalance: 0,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
});

describe("TestnetChecklist", () => {
  it("leads from no wallet to a first deposit", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined, tokenBalance: undefined };
    const { rerender } = visit();
    expect(items()).toEqual(["Connect walletConnect", "Get test USDCGet", "Make your first depositBrowse"]);
    await userEvent.click(screen.getByRole("button", { name: "Connect" }));
    expect(wallet.connect).toHaveBeenCalledTimes(1);

    wallet = { ...wallet, status: "connected", address: "0x1234567890abcdef1234567890abcdef12345678", tokenBalance: 0 };
    rerender(<TestnetChecklist />);
    expect(items()[0]).toBe("Connect wallet(done)");
    await userEvent.click(screen.getByRole("button", { name: "Get" }));
    expect(screen.getByRole("dialog", { name: "Get test USDC" })).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");

    wallet = { ...wallet, tokenBalance: 10_000 };
    rerender(<TestnetChecklist />);
    expect(items()[1]).toBe("Get test USDC(done)");
    expect(screen.getByRole("link", { name: "Browse" })).toHaveAttribute("href", "/campaigns");
  });

  it.each([
    ["on the real network", () => (network.isTestnet = false)],
    ["on the landing", () => (path = "/")],
  ])("is not there %s", (_, happens) => {
    happens();
    visit();

    expect(list()).not.toBeInTheDocument();
  });

  // It would come and go on every visit of somebody who has done all of it.
  it.each([
    ["the wallet is still connecting", () => (wallet = { ...wallet, status: "connecting", address: undefined })],
    ["the balance is not known", () => (wallet = { ...wallet, tokenBalance: undefined })],
    ["the deposits are not known", () => (positions = { isLoading: true })],
  ])("waits while %s", (_, happens) => {
    happens();
    visit();

    expect(list()).not.toBeInTheDocument();
  });

  it("is over for good after a deposit, for any wallet in this browser", () => {
    positions = { data: { positions: [{}] }, isLoading: false };
    visit().unmount();
    positions = { data: { positions: [] }, isLoading: false };
    visit();

    expect(list()).not.toBeInTheDocument();
  });

  // A card would lie on the form of a campaign there.
  it("is a button with the progress on a phone, and opens the steps", async () => {
    visit();
    expect(sheet()).not.toBeInTheDocument();
    await userEvent.click(button(1)!);
    expect(within(sheet()!).getAllByRole("listitem")).toHaveLength(3);

    // The steps make room for what they open.
    await userEvent.click(within(sheet()!).getByRole("button", { name: "Get" }));
    expect(sheet()).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Get test USDC" })).toBeInTheDocument();
  });

  it("leaves the row to the button that switches the network", () => {
    wallet = { ...wallet, status: "wrong-network" };
    visit();

    expect(button(1)).not.toBeInTheDocument();
  });

  it("is over for good when it is closed on a phone", async () => {
    visit();
    await userEvent.click(button(1)!);
    await userEvent.click(within(sheet()!).getByRole("button", { name: "Close" }));

    expect(sheet()).not.toBeInTheDocument();
    expect(button(1)).not.toBeInTheDocument();
    expect(localStorage.getItem("arkenia:testnet-checklist")).not.toBeNull();
  });

  it("is over for good when it is closed", async () => {
    const { unmount } = visit();
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(list()).not.toBeInTheDocument();

    unmount();
    visit();
    expect(list()).not.toBeInTheDocument();
  });
});
