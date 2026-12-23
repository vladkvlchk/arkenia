import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import type { ActivityItem, Cohort } from "@/entities/campaign";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import { RoundsTable } from "./rounds-table";

/**
 * All rounds are listed, those without the viewer too. So each row has to be clear about what of it belongs to
 * them, and a claim must take from the round it stands beside.
 */
const { claim, waitForTransactionReceipt } = vi.hoisted(() => ({
  claim: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let status: WalletStatus;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status, connect() {} }) }));
vi.mock("@/lib/hooks/campaign", () => ({ useClaim: () => claim }));
vi.mock("@tanstack/react-query", async (original) => ({
  ...(await original<typeof import("@tanstack/react-query")>()),
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
}));
vi.mock("wagmi", async (original) => ({
  ...(await original<typeof import("wagmi")>()),
  usePublicClient: () => ({ waitForTransactionReceipt }),
}));

const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;

const round = (index: number, change: Partial<Cohort> = {}): Cohort => ({
  campaignAddress: CAMPAIGN,
  index,
  formedAt: "2026-04-01T10:00:00.000Z",
  totalShares: 1000,
  returned: 200,
  yourShares: 250,
  yourClaimable: 50,
  ...change,
});

const table = (rounds: Cohort[], props: Partial<React.ComponentProps<typeof RoundsTable>> = {}) =>
  render(
    <RoundsTable
      address={CAMPAIGN}
      campaignName="Aurora Compute"
      rounds={rounds}
      accrued={0}
      activity={[]}
      step={5}
      {...props}
    />,
    { wrapper: ToastProvider }
  );

const row = (index: number) => within(screen.getByRole("cell", { name: `Round ${index}` }).closest("tr")!);
const order = () => screen.getAllByRole("row").slice(1).map((tr) => within(tr).getAllByRole("cell")[0].textContent);

beforeEach(() => {
  vi.clearAllMocks();
  status = "connected";
  claim.mockResolvedValue("0xclaim");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", transactionHash: hash }));
});

describe("RoundsTable", () => {
  it("explains what a round is while there is none", () => {
    table([]);

    expect(screen.getByText("No rounds yet")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("begins with the newest, and sorts by any column", async () => {
    table([round(1, { returned: 30 }), round(2, { returned: 10 }), round(3, { returned: 20 })]);
    expect(order()).toEqual(["Round 3", "Round 2", "Round 1"]);

    await userEvent.click(screen.getByRole("button", { name: "Profit returned" }));

    expect(order()).toEqual(["Round 1", "Round 3", "Round 2"]);
  });

  it("knows nothing of anybody's shares without a wallet", () => {
    status = "disconnected";
    table([round(1, { yourShares: 0, yourClaimable: 0 })]);

    expect(row(1).getAllByText("—")).toHaveLength(2);
  });

  it("links each round to the transaction that made it", () => {
    const sent = (cohortIndex: number, txHash: string) =>
      ({ id: txHash, type: "withdraw", actor: CAMPAIGN, amount: 1, cohortIndex, txHash, at: "" }) as ActivityItem;
    table([round(1), round(2)], { activity: [sent(2, "0xsecond"), sent(1, "0xfirst")] });

    expect(row(1).getByRole("link")).toHaveAttribute("href", expect.stringContaining("0xfirst"));
    expect(row(2).getByRole("link")).toHaveAttribute("href", expect.stringContaining("0xsecond"));
  });

  // Rounds read from the chain alone carry no date.
  it("renders a dash rather than an invalid date", () => {
    table([round(1, { formedAt: "" })]);

    expect(row(1).getByText("—")).toBeInTheDocument();
    expect(screen.queryByText("Invalid Date")).not.toBeInTheDocument();
  });
});

describe("RoundsTable claiming", () => {
  it("offers it only where there is something to take", () => {
    table([round(1), round(2, { yourClaimable: 0 }), round(3, { yourShares: 0, yourClaimable: 0 })]);

    expect(screen.getAllByRole("button", { name: /^Claim from/ })).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Claim from round 1" })).toBeInTheDocument();
  });

  it("takes from the round whose row was used, and from no other", async () => {
    const user = userEvent.setup();
    table([round(1), round(2, { yourClaimable: 30 })]);

    await user.click(screen.getByRole("button", { name: "Claim from round 2" }));
    expect(screen.getByRole("dialog", { name: "Claim profit" })).toHaveTextContent("Round 2");
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Claim" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(claim).toHaveBeenCalledTimes(1);
    expect(claim).toHaveBeenCalledWith(CAMPAIGN, [2]);
  });

  it("still says that it is done when the row has moved out of those shown", async () => {
    const user = userEvent.setup();
    const props = { address: CAMPAIGN, campaignName: "Aurora Compute", accrued: 0, activity: [], step: 1 };
    const view = table([round(1), round(2, { yourClaimable: 30 })], props);
    await user.click(screen.getByRole("button", { name: "Claimable" }));
    expect(order()).toEqual(["Round 1"]);

    await user.click(screen.getByRole("button", { name: "Claim from round 1" }));
    await user.click(within(screen.getByRole("dialog")).getByRole("button", { name: "Claim" }));
    await screen.findByRole("dialog", { name: "Done" });
    view.rerender(<RoundsTable {...props} rounds={[round(1, { yourClaimable: 0 }), round(2, { yourClaimable: 30 })]} />);

    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent("50 USDC is in your wallet.");
    await user.keyboard("{Escape}");
    expect(order()).toEqual(["Round 2"]);
  });

  // Every claim pays it out, so a window that left it out would name less than what arrives.
  it("says that profit of no round comes along", async () => {
    table([round(1)], { accrued: 5 });
    await userEvent.click(screen.getByRole("button", { name: "Claim from round 1" }));

    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByText("From shares you traded").parentElement).toHaveTextContent(/^From shares you traded5 /);
    expect(dialog.getByText("You receive").parentElement).toHaveTextContent(/^You receive55 /);
  });
});
