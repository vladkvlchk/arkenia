import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ToastProvider } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { Cohort } from "@/entities/campaign";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import { PositionCard } from "./position-card";

/**
 * One claim takes the profit of every round. The list of rounds is what the contract pays for: a wrong list does
 * not fail, it pays less than the button has promised.
 */
const { claim, connect, waitForTransactionReceipt } = vi.hoisted(() => ({
  claim: vi.fn(),
  connect: vi.fn(),
  waitForTransactionReceipt: vi.fn(),
}));
let status: WalletStatus;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status, connect }) }));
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

const round = (index: number, yourShares: number, yourClaimable: number): Cohort => ({
  campaignAddress: CAMPAIGN,
  index,
  formedAt: "2026-04-01T10:00:00.000Z",
  totalShares: 1000,
  returned: 200,
  yourShares,
  yourClaimable,
});

const card = (rounds?: Cohort[], accrued = 0) => (
  <PositionCard
    address={CAMPAIGN}
    campaignName="Aurora Compute"
    refundable={rounds && 500}
    rounds={rounds}
    accrued={accrued}
  />
);
const row = (label: string) => screen.getByText(label).parentElement;
const dialog = () => within(screen.getByRole("dialog"));

async function openClaim(rounds: Cohort[], accrued?: number) {
  const user = userEvent.setup();
  const view = render(card(rounds, accrued), { wrapper: ToastProvider });
  await user.click(screen.getByRole("button", { name: "Claim profit" }));
  return { user, ...view };
}

beforeEach(() => {
  vi.clearAllMocks();
  status = "connected";
  claim.mockResolvedValue("0xclaim");
  waitForTransactionReceipt.mockImplementation(async ({ hash }) => ({ status: "success", logs: [], transactionHash: hash }));
});

describe("PositionCard", () => {
  it("asks for a wallet instead of showing zeroes that are not true", async () => {
    status = "disconnected";
    render(card([]), { wrapper: ToastProvider });

    expect(screen.queryByText("Refundable")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Connect wallet" }));
    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("adds up the shares and the profit of all rounds, and of none", () => {
    render(card([round(1, 250, 40), round(2, 100, 2.5)], 0.25), { wrapper: ToastProvider });

    expect(row("Refundable")).toHaveTextContent(`500 ${TOKEN_SYMBOL}`);
    expect(row("Shares")).toHaveTextContent("350");
    expect(row("Claimable")).toHaveTextContent(`42.75 ${TOKEN_SYMBOL}`);
  });

  // For somebody with 500 in the pool, "Refundable 0" is a shock and not a loading state.
  it("says nothing about money that the network has not told about", () => {
    render(card(undefined), { wrapper: ToastProvider });

    for (const label of ["Refundable", "Shares", "Claimable"]) expect(row(label)).toHaveTextContent(`${label}—`);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("does not take a part of it for all of it", () => {
    render(card([round(1, 250, 40), { ...round(2, 0, 0), yourShares: undefined, yourClaimable: undefined }]), {
      wrapper: ToastProvider,
    });

    for (const label of ["Shares", "Claimable"]) expect(row(label)).toHaveTextContent(`${label}—`);
  });

  it("offers no claim when there is nothing to take", () => {
    render(card([round(1, 250, 0)]), { wrapper: ToastProvider });

    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});

describe("PositionCard claiming", () => {
  it("takes the profit of exactly the rounds that have some", async () => {
    const { user } = await openClaim([round(1, 250, 40), round(2, 100, 0), round(3, 50, 2.5)]);
    expect(dialog().getByText("2 rounds")).toBeInTheDocument();
    expect(claim).not.toHaveBeenCalled();

    await user.click(dialog().getByRole("button", { name: "Claim" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toHaveTextContent(`42.50 ${TOKEN_SYMBOL} is in your wallet`);
    expect(claim).toHaveBeenCalledWith(CAMPAIGN, [1, 3]);
  });

  // Sold shares had earned something before they changed hands. It has no round, and needs no round to be claimed.
  it("takes what traded shares had earned, even where that is all there is", async () => {
    const { user } = await openClaim([round(1, 0, 0)], 24.83);
    expect(dialog().getByText("From shares you traded").parentElement).toHaveTextContent(`24.83 ${TOKEN_SYMBOL}`);
    expect(dialog().queryByText("Your shares")).not.toBeInTheDocument();

    await user.click(dialog().getByRole("button", { name: "Claim" }));

    expect(await screen.findByRole("dialog", { name: "Done" })).toBeInTheDocument();
    expect(claim).toHaveBeenCalledWith(CAMPAIGN, []);
  });

  // The button goes as soon as the page hears that nothing is left. The window it opened must not go with it.
  it("still says that it is done once there is nothing left to claim", async () => {
    const { user, rerender } = await openClaim([round(1, 250, 40)]);
    await user.click(dialog().getByRole("button", { name: "Claim" }));
    await screen.findByRole("dialog", { name: "Done" });

    rerender(card([round(1, 250, 0)]));

    expect(screen.getByRole("dialog", { name: "Done" })).toHaveTextContent(`40 ${TOKEN_SYMBOL} is in your wallet`);
    expect(screen.queryByRole("button", { name: "Claim profit", hidden: true })).not.toBeInTheDocument();
  });

  it("goes back to the review when it is declined", async () => {
    claim.mockRejectedValue(new Error("User rejected the request"));
    const { user } = await openClaim([round(1, 250, 40)]);
    await user.click(dialog().getByRole("button", { name: "Claim" }));

    expect(await screen.findByText("Claim cancelled")).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Claim profit" })).toBeInTheDocument();
  });
});
