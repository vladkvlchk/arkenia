import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { maxUint256 } from "viem";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { LiveCohort } from "@/entities/campaign";
import { CAMPAIGN, ME, order, round } from "@/features/premarket/test-helpers";
import PremarketPage from "./page";

/** The parts are tested on their own. Here it is about what changes, or does not come, while somebody is on the page. */
const { connect, useApiOrderBook, useCohortsView, signOrder } = vi.hoisted(() => ({
  connect: vi.fn(),
  useApiOrderBook: vi.fn(),
  useCohortsView: vi.fn(),
  signOrder: vi.fn(),
}));
let count: number;
let me: typeof ME | undefined;

vi.mock("next/navigation", () => ({ useParams: () => ({ address: CAMPAIGN }) }));
vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: me ? "connected" : "disconnected", address: me, connect }) }));
vi.mock("@/lib/hooks/api", () => ({ useApiOrderBook, useApiAccountOrders: () => ({ data: [] }) }));
vi.mock("@/lib/hooks/campaign-data", () => ({
  useCampaignView: () => ({ campaign: { address: CAMPAIGN, name: "Aurora Compute", cohortCount: count } }),
  useCohortsView,
}));
vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({}),
  useTokenActions: () => ({}),
  useToken: () => ({ allowance: maxUint256, balance: 1_000_000_000n }),
  useNeedsSettling: () => false,
}));
vi.mock("@/lib/hooks/premarket", () => ({ usePremarket: () => ({ signOrder }) }));
vi.mock("@/lib/api/client", async (original) => ({
  ...(await original<typeof import("@/lib/api/client")>()),
  api: { submitOrder: vi.fn().mockResolvedValue({}) },
}));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
}));

const refetch = vi.fn();
const answer = { data: { orders: [order()], book: { bids: [], asks: [] }, trades: [] }, isLoading: false, refetch };
const silence = { data: undefined, isLoading: false, isError: true, refetch };
const has = (...cohorts: LiveCohort[]) => {
  count = cohorts.length;
  useCohortsView.mockReturnValue({ cohorts, accrued: 0, isError: false, refetch });
};
const stat = (label: string) => screen.getByText(label).parentElement;

beforeEach(() => {
  vi.clearAllMocks();
  me = ME;
  useApiOrderBook.mockReturnValue(answer);
  signOrder.mockResolvedValue("0xsignature");
  has(round(1, 40), round(2, 5));
});

describe("PremarketPage", () => {
  it("begins with the newest round, and shows another one on demand", async () => {
    const user = userEvent.setup();
    render(<PremarketPage />, { wrapper: ToastProvider });
    expect(stat("Your shares")).toHaveTextContent("5");
    expect(useApiOrderBook).toHaveBeenLastCalledWith(CAMPAIGN.toLowerCase(), 2);

    await user.click(screen.getByRole("combobox", { name: "Round" }));
    await user.click(screen.getByRole("option", { name: "Round 1" }));

    expect(stat("Your shares")).toHaveTextContent("40");
    expect(useApiOrderBook).toHaveBeenLastCalledWith(CAMPAIGN.toLowerCase(), 1);
  });

  /** The creator can send money to work at any moment, also between the look at an order and the signature. */
  it("signs for the round that was reviewed, whatever is new since then", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<PremarketPage />, { wrapper: ToastProvider });
    await user.type(screen.getByLabelText("Price per share"), "1.2");
    await user.type(screen.getByLabelText("Shares"), "100");
    await user.click(screen.getByRole("button", { name: "Sign order" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("Round 2");

    has(round(1, 40), round(2, 5), round(3));
    rerender(<PremarketPage />);
    expect(screen.getByRole("dialog")).toHaveTextContent("Round 2");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Sign order" }));

    await screen.findByRole("dialog", { name: "Done" });
    expect(signOrder).toHaveBeenCalledWith(expect.objectContaining({ cohortId: 2n }));
  });

  // The button asks for a wallet at the very end, when all is written. To write it again would be a poor welcome.
  it("keeps an order that was written before the wallet was connected", async () => {
    const user = userEvent.setup();
    const unread = { yourShares: undefined, yourClaimable: undefined };
    me = undefined;
    has({ ...round(1), ...unread });
    const { rerender } = render(<PremarketPage />, { wrapper: ToastProvider });
    await user.type(screen.getByLabelText("Price per share"), "1.2");
    await user.type(screen.getByLabelText("Shares"), "100");
    await user.click(screen.getByRole("button", { name: "Sign order" }));
    expect(connect).toHaveBeenCalledTimes(1);

    me = ME;
    rerender(<PremarketPage />);
    expect(stat("Your shares")).toHaveTextContent("—");
    has(round(1, 40));
    rerender(<PremarketPage />);
    expect(stat("Your shares")).toHaveTextContent("40");
    await user.click(screen.getByRole("button", { name: "Sign order" }));

    expect(screen.getByRole("dialog")).toHaveTextContent(`You pay120 ${TOKEN_SYMBOL}`);
  });
});

/** "No orders yet" and "0 shares" are statements. While nobody has made them, they would send people away. */
describe("PremarketPage without an answer", () => {
  it("says so when the server is silent, and asks it again on demand", async () => {
    useApiOrderBook.mockReturnValue(silence);
    render(<PremarketPage />, { wrapper: ToastProvider });

    for (const text of ["No orders yet", "Nobody else has an order here", /You have no open orders/, "No trades yet"]) {
      expect(screen.queryByText(text)).not.toBeInTheDocument();
    }
    expect(stat("Best ask")).toHaveTextContent("—");
    // The network has answered, so an order can be written.
    expect(screen.getByRole("button", { name: "Sign order" })).toBeInTheDocument();

    await userEvent.click(within(screen.getByRole("alert")).getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalled();
  });

  it("says so when the network is silent", () => {
    useCohortsView.mockReturnValue({ cohorts: undefined, accrued: 0, isError: true, refetch });
    render(<PremarketPage />, { wrapper: ToastProvider });

    expect(stat("Your shares")).toHaveTextContent("—");
    expect(screen.getByRole("alert")).toHaveTextContent("Your money is safe on-chain.");
    expect(screen.queryByRole("button", { name: "Sign order" })).not.toBeInTheDocument();
    // The server has answered, so there is a book.
    expect(screen.getByText("Order book").closest("section")).toHaveTextContent("1.50");
  });

  it("does not call it an error while the answer is on its way", () => {
    useApiOrderBook.mockReturnValue({ ...silence, isLoading: true, isError: false });
    useCohortsView.mockReturnValue({ cohorts: undefined, accrued: 0, isError: false, refetch });
    render(<PremarketPage />, { wrapper: ToastProvider });

    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });
});
