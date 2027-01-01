import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { Campaign } from "@/entities/campaign";
import type { AccountPosition, ApiActivityItem, ApiOrder } from "@/lib/api/client";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { order } from "@/features/premarket/test-helpers";
import { ProfileScreen } from "./profile-screen";

/**
 * The figures at the top are sums that nobody can check by eye, and the claim is as many transactions as there are
 * campaigns with profit. Whatever stops in the middle must leave no doubt about what has arrived.
 */
const { claim, cancelOrder, refetch, waitForTransactionReceipt } = vi.hoisted(() => ({
  claim: vi.fn(),
  cancelOrder: vi.fn(),
  refetch: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));

let wallet: WalletView;
let positions: AccountPosition[] | undefined;
let earned: number | undefined;
let orders: ApiOrder[] | undefined;
let history: ApiActivityItem[] | undefined;
let campaigns: Campaign[];
let isPaused: boolean;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(window.location.search) }));
vi.mock("@/lib/hooks/account", () => ({
  useAccountPositions: () => ({ positions, earned, isLoading: false, refetch }),
}));
vi.mock("@/lib/hooks/api", () => ({
  useApiAccountOrders: () => ({ data: orders, isLoading: false, refetch }),
  useApiAccountActivity: () => ({ data: history, isLoading: false, refetch }),
}));
vi.mock("@/lib/hooks/campaign-data", () => ({
  useAllCampaigns: () => ({ campaigns, isLoading: false, isError: false, retry: refetch }),
}));
vi.mock("@/lib/hooks/campaign", () => ({ useClaim: () => claim, useIsCreationPaused: () => isPaused }));
vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ cancelOrder }) }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const ME = "0x1234567890abcdef1234567890abcdef12345678" as const;
const SOMEBODY = "0x9999999999999999999999999999999999999999" as const;
const AURORA = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
const QUARRY = "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" as const;

/** [round, shares, profit to claim] for each round. */
const position = (campaignAddress: `0x${string}`, name: string, refundable: number, rounds: number[][], accrued = 0) => ({
  campaignAddress,
  campaignName: name,
  status: "returning" as const,
  refundable,
  accrued,
  totalClaimable: rounds.reduce((sum, [, , claimable]) => sum + claimable, accrued),
  cohorts: rounds.map(([index, shares, claimable]) => ({ index, shares, claimable })),
});

const campaign = (address: `0x${string}`, name: string, change: Partial<Campaign> = {}): Campaign => ({
  address,
  name,
  description: "",
  creator: { address: SOMEBODY },
  status: "returning",
  poolClosed: false,
  poolBalance: 0,
  totalDeposited: 0,
  totalWithdrawn: 0,
  totalReturned: 0,
  cohortCount: 0,
  believers: 0,
  createdAt: "2026-07-10T00:00:00.000Z",
  ...change,
});

const profile = (address?: `0x${string}`) => render(<ProfileScreen address={address} />, { wrapper: ToastProvider });
/** What stands under a name in the row of figures. */
const figure = (label: string) =>
  screen.getAllByText(label).find((e) => !e.closest("th, [role=tab]"))!.parentElement!.textContent!.replace(label, "");
const dialog = () => within(screen.getByRole("dialog"));
const rows = () => screen.getAllByRole("row").slice(1);

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState(null, "", "/profile/me");
  isPaused = false;
  wallet = { status: "connected", address: ME, connect: vi.fn(), disconnect: vi.fn(), switchNetwork: vi.fn() };
  positions = [];
  earned = 0;
  orders = [];
  history = [];
  campaigns = [campaign(AURORA, "Aurora Compute"), campaign(QUARRY, "Quarry Rail", { poolClosed: true })];
  claim.mockResolvedValue("0xclaim");
  cancelOrder.mockResolvedValue("0xcancel");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});
afterEach(() => window.history.replaceState(null, "", "/"));

describe("ProfileScreen", () => {
  it("asks for a wallet before it can show whose account it is", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    profile();

    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Connect wallet" }));
    expect(wallet.connect).toHaveBeenCalledTimes(1);
  });

  // Accounts are public. A link to one has to work for somebody without a wallet.
  it("shows another account to anybody, with nothing to claim or to cancel", async () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    positions = [position(AURORA, "Aurora Compute", 100, [[1, 400, 25]])];
    orders = [order({ campaignAddress: AURORA })];
    profile(SOMEBODY);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Account");
    expect(figure("Claimable")).toBe("25");
    expect(screen.queryByRole("button", { name: /^Claim( |$)/ })).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("tab", { name: "Open orders" }));
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /^Cancel/ })).not.toBeInTheDocument();
  });

  it("knows the viewer's own account under its address, in any case of its letters", () => {
    positions = [position(AURORA, "Aurora Compute", 0, [[1, 400, 25]])];
    profile(ME.toUpperCase().replace("0X", "0x") as typeof ME);

    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Your account");
    expect(screen.getByRole("button", { name: "Claim" })).toBeInTheDocument();
  });
});

describe("ProfileScreen figures", () => {
  it("adds up all campaigns, without the noise of computer fractions", () => {
    positions = [
      position(AURORA, "Aurora Compute", 100.1, [[1, 400, 1000]]),
      position(QUARRY, "Quarry Rail", 250.2, [[1, 100, 300], [2, 200, 19.999999]]),
    ];
    earned = 1500;
    profile();

    expect(figure("Refundable")).toBe("350.30");
    expect(figure("At work")).toBe("700");
    expect(figure("Total invested")).toMatch(/^1.050\.30$/);
    // Never more than can be claimed: 320.00 would be.
    expect(figure("Claimable")).toMatch(/^1.319\.99$/);
    expect(figure("Profit earned")).toMatch(/^1.500$/);
  });

  it("shows zeroes for an empty account, and the way to a first deposit", () => {
    profile();

    expect(figure("Total invested")).toBe("0");
    expect(screen.queryByText("Profit ready to claim")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Browse campaigns" })).toHaveAttribute("href", "/campaigns");
  });

  // Zeroes would say that the money is gone.
  it("does not call an account empty when nobody has answered", async () => {
    positions = undefined;
    earned = undefined;
    profile();

    expect(figure("Total invested")).toBe("—");
    expect(screen.queryByText("No positions yet")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("leaves out what the server does not say", () => {
    earned = undefined;
    profile();

    expect(screen.queryByText("Profit earned")).not.toBeInTheDocument();
  });
});

describe("ProfileScreen claiming from all campaigns", () => {
  const steps = () => dialog().getAllByRole("listitem").map((li) => li.textContent);
  const press = (user: ReturnType<typeof userEvent.setup>, name: string) =>
    user.click(dialog().getByRole("button", { name }));

  it("takes one campaign after another, the largest first, each with the rounds that have something", async () => {
    positions = [
      position(AURORA, "Aurora Compute", 0, [[1, 400, 20], [2, 100, 0], [3, 50, 5]]),
      position(QUARRY, "Quarry Rail", 0, [[1, 100, 75]]),
    ];
    const user = userEvent.setup();
    profile();
    expect(screen.getByText("From 2 campaigns, one transaction for each")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Claim all" }));
    expect(steps()).toEqual([`1. Claim from Quarry Rail75 ${TOKEN_SYMBOL}`, `2. Claim from Aurora Compute25 ${TOKEN_SYMBOL}`]);
    await press(user, "Claim from Quarry Rail");
    await dialog().findByRole("button", { name: "Claim from Aurora Compute" });
    expect(claim.mock.calls).toEqual([[QUARRY, [1]]]);

    await press(user, "Claim from Aurora Compute");
    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent("All of your profit is in your wallet.");
    expect(claim).toHaveBeenLastCalledWith(AURORA, [1, 3]);
  });

  it("keeps what has arrived when the next one is declined", async () => {
    positions = [
      position(AURORA, "Aurora Compute", 0, [[1, 400, 25]]),
      position(QUARRY, "Quarry Rail", 0, [[1, 100, 75]]),
    ];
    claim.mockResolvedValueOnce("0xfirst").mockRejectedValueOnce(new Error("User rejected the request"));
    const user = userEvent.setup();
    profile();
    await user.click(screen.getByRole("button", { name: "Claim all" }));
    await press(user, "Claim from Quarry Rail");
    await user.click(await dialog().findByRole("button", { name: "Claim from Aurora Compute" }));

    expect(await screen.findByText("Claim cancelled")).toBeInTheDocument();
    expect(steps()).toEqual([
      `1. Claim from Quarry Rail75 ${TOKEN_SYMBOL}(done)`,
      `2. Claim from Aurora Compute25 ${TOKEN_SYMBOL}`,
    ]);
    expect(dialog().getByText("You receive").parentElement).toHaveTextContent(`25 ${TOKEN_SYMBOL}`);
  });

  it("says nothing of several transactions where one is enough", async () => {
    // Profit of shares that were sold: it belongs to no round, and the contract pays it with an empty list.
    positions = [position(AURORA, "Aurora Compute", 0, [[1, 0, 0]], 40), position(QUARRY, "Quarry Rail", 10, [])];
    const user = userEvent.setup();
    profile();
    expect(screen.getByText("From Aurora Compute")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Claim" }));
    await press(user, "Claim");

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent(`40 ${TOKEN_SYMBOL} is in your wallet.`);
    expect(claim).toHaveBeenCalledWith(AURORA, []);
  });
});

describe("ProfileScreen tabs", () => {
  it("opens the one from the address, and writes the chosen one there", async () => {
    window.history.replaceState(null, "", "/profile/me?tab=history");
    profile();
    expect(screen.getByRole("tab", { name: "History" })).toHaveAttribute("aria-selected", "true");

    await userEvent.click(screen.getByRole("tab", { name: "Open orders" }));
    expect(window.location.search).toBe("?tab=orders");
    await userEvent.click(screen.getByRole("tab", { name: "Positions" }));
    expect(window.location.search).toBe("");
  });

  it("opens the first one for an address that makes no sense", () => {
    window.history.replaceState(null, "", "/profile/me?tab=treasure");
    profile();

    expect(screen.getByRole("tab", { name: "Positions" })).toHaveAttribute("aria-selected", "true");
  });

  it("lists positions with their campaign, the one with most profit first", async () => {
    positions = [
      position(QUARRY, "Quarry Rail", 10, []),
      position(AURORA, "Aurora Compute", 0, [[1, 400, 20], [2, 100, 0]]),
    ];
    profile();

    const [aurora, quarry] = rows();
    expect(within(aurora).getByRole("link", { name: /^Aurora Compute/ })).toHaveAttribute("href", `/campaign/${AURORA}`);
    expect(aurora).toHaveTextContent("Open");
    expect(aurora).toHaveTextContent("500");
    expect(quarry).toHaveTextContent("Closed");
    // Only where there is something to take.
    expect(screen.getAllByRole("button", { name: /^Claim from/ })).toHaveLength(1);
  });

  it("takes a cancelled order out of the list at once, and still says that it is done", async () => {
    window.history.replaceState(null, "", "/profile/me?tab=orders");
    orders = [order({ campaignAddress: AURORA }), order({ campaignAddress: QUARRY, side: "bid", price: 2 })];
    const user = userEvent.setup();
    profile();

    await user.click(screen.getByRole("button", { name: "Cancel the ask at 1.50 in Aurora Compute" }));
    await user.click(dialog().getByRole("button", { name: "Cancel order" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    await waitFor(() => expect(rows()).toHaveLength(1));
    expect(rows()[0]).toHaveTextContent("Quarry Rail");
  });

  it("still says that it is done when there is no order left", async () => {
    window.history.replaceState(null, "", "/profile/me?tab=orders");
    orders = [order({ campaignAddress: AURORA })];
    const user = userEvent.setup();
    profile();

    await user.click(screen.getByRole("button", { name: /^Cancel the ask/ }));
    await user.click(dialog().getByRole("button", { name: "Cancel order" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(await screen.findByText("No open orders")).toBeInTheDocument();
  });

  /** The most profit comes first, so a claimed row moves to the end, and out of the first ten. */
  it("still says that a claim is done when its row is no longer among those shown", async () => {
    const many = (claimed?: string) =>
      Array.from({ length: 12 }, (_, i) => {
        const address = `0x${(i + 1).toString(16).repeat(40).slice(0, 40)}` as `0x${string}`;
        const name = `Campaign ${i + 1}`;
        return position(address, name, 5, [[1, 100, name === claimed ? 0 : 50 - i]]);
      });
    positions = many();
    const user = userEvent.setup();
    const view = profile();
    expect(rows()).toHaveLength(10);

    waitForTransactionReceipt.mockImplementation(async ({ hash }) => {
      positions = many("Campaign 1");
      return { status: "success", logs: [], transactionHash: hash };
    });
    await user.click(screen.getByRole("button", { name: "Claim from Campaign 1" }));
    await user.click(dialog().getByRole("button", { name: "Claim" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    view.rerender(<ProfileScreen />);
    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent(`50 ${TOKEN_SYMBOL} is in your wallet.`);
    await user.keyboard("{Escape}");
    expect(rows()).toHaveLength(10);
    expect(screen.queryByRole("link", { name: /^Campaign 1\b/ })).not.toBeInTheDocument();
  });

  it("tells the history with the names of campaigns, and the address where there is no name", async () => {
    window.history.replaceState(null, "", "/profile/me?tab=history");
    const event = (id: string, change: Partial<ApiActivityItem>): ApiActivityItem => ({
      id,
      type: "deposit",
      actor: ME,
      amount: 100,
      txHash: "0xabc",
      at: `2026-03-1${id}T10:00:00.000Z`,
      campaignAddress: AURORA,
      ...change,
    });
    history = [
      event("5", { type: "claim", campaignAddress: ME }),
      event("4", { type: "sell", cohortIndex: 2 }),
      event("3", { type: "airdrop" as ApiActivityItem["type"] }),
      event("2", { type: "close", amount: 0, campaignAddress: QUARRY }),
      event("1", {}),
    ];
    profile();

    const cells = rows().map((tr) => within(tr).getAllByRole("cell").map((td) => td.textContent));
    expect(cells.map((c) => c[2])).toEqual(["0x1234…5678", "Aurora Compute", "Aurora Compute", "Quarry Rail", "Aurora Compute"]);
    expect(cells.map((c) => c[1].split("Aurora")[0].trim())).toMatchObject([
      expect.stringMatching(/^Claim/),
      "Sold shares round 2",
      "airdrop",
      expect.stringMatching(/^Deposits closed/),
      "Deposit",
    ]);
    expect(cells[3][3]).toBe("—");
    expect(screen.queryByText(/undefined/)).not.toBeInTheDocument();
  });

  it("leads from an order to the premarket, because an order has no transaction", () => {
    window.history.replaceState(null, "", "/profile/me?tab=history");
    const at = "2026-03-15T10:00:00.000Z";
    const sold = { actor: ME, amount: 55, cohortIndex: 2, at, campaignAddress: AURORA };
    history = [
      { ...sold, id: "2", type: "sell", txHash: "0xabc" },
      { ...sold, id: "1", type: "order" },
    ];
    profile();

    const links = rows().map((tr) => within(tr).getByRole("link", { name: /^View/ }));
    expect(rows()[1]).toHaveTextContent(/Order listed round 2.*55/);
    expect(links[0]).toHaveAttribute("href", expect.stringMatching(/\/tx\/0xabc$/));
    expect(links[1]).toHaveAttribute("href", `/campaign/${AURORA}/premarket`);
  });

  it("lists the campaigns that the account has created, to manage them", async () => {
    campaigns = [campaign(AURORA, "Aurora Compute", { creator: { address: ME } }), campaign(QUARRY, "Quarry Rail")];
    profile();
    await userEvent.click(screen.getByRole("tab", { name: "My campaigns" }));

    expect(rows()).toHaveLength(1);
    expect(screen.getByRole("link", { name: "Manage: Aurora Compute" })).toHaveAttribute("href", `/campaign/${AURORA}`);
    expect(screen.getByRole("link", { name: /New campaign/ })).toHaveAttribute("href", "/create");
  });

  it("offers no new campaign while they are paused", async () => {
    isPaused = true;
    campaigns = [campaign(AURORA, "Aurora Compute", { creator: { address: ME } })];
    profile();
    await userEvent.click(screen.getByRole("tab", { name: "My campaigns" }));

    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("link", { name: /New campaign/ })).not.toBeInTheDocument();
  });
});
