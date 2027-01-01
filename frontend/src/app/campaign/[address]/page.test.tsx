import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { Campaign } from "@/entities/campaign";
import { CAMPAIGN, ME, round } from "@/features/premarket/test-helpers";
import CampaignPage from "./page";

/**
 * The parts are tested on their own. Here it is about figures that nobody has given: a zero in their place tells people
 * that their money is gone.
 */
const { useApiCampaignActivity, useCohortsView, useRefundable, useUpdates, refetch } = vi.hoisted(() => ({
  useApiCampaignActivity: vi.fn(),
  useCohortsView: vi.fn(),
  useRefundable: vi.fn(),
  useUpdates: vi.fn(),
  refetch: vi.fn(),
}));
let campaign: Campaign;

vi.mock("@/shared/config", async (original) => ({
  ...(await original<typeof import("@/shared/config")>()),
  API_ENABLED: true,
}));
vi.mock("next/navigation", () => ({ useParams: () => ({ address: CAMPAIGN }) }));
vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status: "connected", address: ME, tokenBalance: 100 }) }));
vi.mock("@/lib/hooks/api", () => ({ useApiCampaignActivity, useApiAccountOrders: () => ({ data: [] }) }));
vi.mock("@/lib/hooks/updates", () => ({ useUpdates, usePostUpdate: () => vi.fn() }));
vi.mock("@/lib/hooks/campaign-data", () => ({ useCampaignView: () => ({ campaign }), useCohortsView }));
vi.mock("@/lib/hooks/campaign", () => ({
  useCampaignActions: () => ({}),
  useTokenActions: () => ({}),
  useToken: () => ({ allowance: 0n }),
  useClaim: () => vi.fn(),
  useRefundable,
}));
vi.mock("@/features/details/details-history", () => ({ DetailsHistory: () => null }));
vi.mock("@/features/details/details-status", () => ({ DetailsStatus: () => null }));
vi.mock("@/features/details/edit-details-dialog", () => ({ EditDetailsDialog: () => null }));
vi.mock("@/features/creator/manage-panel", () => ({ ManagePanel: () => null }));
vi.mock("@/features/money-flow/money-flow", () => ({ MoneyFlow: () => null }));
vi.mock("@/widgets/campaign-community/campaign-community", () => ({ CampaignCommunity: () => null }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({}),
}));

const page = () => render(<CampaignPage />, { wrapper: ToastProvider });
/** In the head of the page, or in the card of the viewer. */
const stat = (label: string) => screen.getByText(label, { selector: "div" }).parentElement;
const mine = (label: string) => screen.getByText(label, { selector: "dt" }).parentElement;
const section = (title: string) => screen.getByRole("heading", { name: title }).closest("section")!;

beforeEach(() => {
  vi.clearAllMocks();
  campaign = {
    address: CAMPAIGN,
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
  useRefundable.mockReturnValue(25_000_000n);
  useCohortsView.mockReturnValue({
    cohorts: [{ ...round(1, 40), returned: 50 }, { ...round(2, 5), returned: 12.5 }],
    accrued: 0,
    isError: false,
    refetch,
  });
  useApiCampaignActivity.mockReturnValue({ data: [], isLoading: false, refetch });
  useUpdates.mockReturnValue({ list: [], isLoading: false, error: null });
});

describe("CampaignPage", () => {
  it("shows what the viewer has in it", () => {
    page();

    expect(mine("Refundable")).toHaveTextContent("25");
    expect(mine("Shares")).toHaveTextContent("45");
    expect(screen.getByText("No activity yet")).toBeInTheDocument();
  });

  it("says where else the campaign can be found, with or without words about it", () => {
    campaign.links = { x: "https://x.com/aurora" };
    page();
    expect(within(section("About")).getByRole("link", { name: "X" })).toHaveAttribute("href", "https://x.com/aurora");
  });

  it("has nothing to say about a campaign without words and links", () => {
    campaign.links = {};
    page();
    expect(screen.queryByRole("heading", { name: "About" })).not.toBeInTheDocument();
  });

  // The contract itself keeps no such sum. The server does, and it may be down.
  it("adds up what was returned when the server does not say it", () => {
    campaign.totalReturned = undefined;
    page();

    expect(stat("Profit returned")).toHaveTextContent("62.50");
  });

  it("claims nothing while the network is silent, and asks it again on demand", async () => {
    campaign.totalReturned = undefined;
    useRefundable.mockReturnValue(undefined);
    useCohortsView.mockReturnValue({ cohorts: undefined, accrued: 0, isError: true, refetch });
    page();

    for (const label of ["Refundable", "Shares", "Claimable"]) expect(mine(label)).toHaveTextContent("—");
    expect(stat("Profit returned")).toHaveTextContent("—");
    await userEvent.click(within(section("Funding rounds")).getByRole("button", { name: "Retry" }));
    expect(refetch).toHaveBeenCalledTimes(1);
  });

  // The rounds are known before the shares of whoever has just connected a wallet.
  it("does not say that there is nothing to sell before it knows", async () => {
    const unread = { yourShares: undefined, yourClaimable: undefined };
    useCohortsView.mockReturnValue({ cohorts: [{ ...round(1), ...unread }], accrued: 0, isError: false, refetch });
    page();
    await userEvent.click(screen.getByRole("tab", { name: "Sell" }));

    expect(mine("Shares")).toHaveTextContent("—");
    expect(screen.queryByText("No shares to sell")).not.toBeInTheDocument();
    expect(within(section("Funding rounds")).getByRole("table")).toBeInTheDocument();
  });

  describe("with updates", () => {
    const HELLO = { id: "1", createdAt: "2026-12-24T09:00:00.000Z", body: "Round 1 is at work." };

    it("has them behind the last name in the row, after the way to the premarket", async () => {
      useUpdates.mockReturnValue({ list: [HELLO], isLoading: false, error: null });
      page();
      const row = screen.getByRole("link", { name: "Premarket" }).parentElement!;
      expect(row).toHaveTextContent(/^OverviewRoundsActivityPremarketUpdates$/);

      await userEvent.click(screen.getByRole("tab", { name: "Updates" }));
      expect(section("Updates")).toHaveTextContent("Round 1 is at work.");
      expect(screen.queryByRole("button", { name: "Write an update" })).not.toBeInTheDocument();
      expect(screen.queryByRole("heading", { name: "Funding rounds" })).not.toBeInTheDocument();
    });

    it("lets the creator begin", async () => {
      campaign.creator = { address: ME };
      page();
      await userEvent.click(screen.getByRole("tab", { name: "Updates" }));
      expect(screen.getByRole("button", { name: "Write an update" })).toBeInTheDocument();
    });
  });

  it("does not call it quiet when the server is silent", () => {
    useApiCampaignActivity.mockReturnValue({ data: undefined, isLoading: false, refetch });
    page();

    expect(screen.queryByText("No activity yet")).not.toBeInTheDocument();
    expect(within(section("Activity")).getByRole("alert")).toHaveTextContent("Couldn’t load this data");
    // What comes from the network is there all the same.
    expect(within(section("Funding rounds")).getByRole("table")).toBeInTheDocument();
  });
});
