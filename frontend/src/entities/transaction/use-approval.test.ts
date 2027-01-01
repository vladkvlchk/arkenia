import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";
import { CAMPAIGN, ME, OTHER, order } from "@/features/premarket/test-helpers";
import { useApproval } from "./use-approval";

/**
 * Whatever a contract may take from a wallet is what a flaw in that contract could cost its owner. So the amount is
 * what matters here: no more than is about to be paid, and no less than what the open bids still need.
 */
const { approve, useApiAccountOrders } = vi.hoisted(() => ({ approve: vi.fn(), useApiAccountOrders: vi.fn() }));
let allowance: bigint;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ address: ME }) }));
vi.mock("@/lib/hooks/api", () => ({ useApiAccountOrders }));
vi.mock("@/lib/hooks/campaign", () => ({
  useTokenActions: () => ({ approve }),
  useToken: () => ({ allowance }),
}));

const open = (...data: ApiOrder[]) => useApiAccountOrders.mockReturnValue({ data });
const steps = (amount: bigint) => renderHook(() => useApproval(CAMPAIGN)).result.current(amount);
/** What the wallet is asked to approve for a payment of this size. */
async function approved(amount: bigint) {
  for (const step of steps(amount)) await step.send(vi.fn());
  return approve.mock.calls;
}

beforeEach(() => {
  vi.clearAllMocks();
  allowance = 0n;
  open();
});

describe("useApproval", () => {
  it("asks for the amount that is needed, and for no more", async () => {
    expect(await approved(250_000_001n)).toEqual([[CAMPAIGN, 250_000_001n]]);
  });

  it("asks for nothing when the campaign may take that much already", () => {
    allowance = 250_000_000n;

    expect(steps(250_000_000n)).toEqual([]);
    expect(steps(250_000_001n)).toHaveLength(1);
  });

  it("says how much it is", () => {
    expect(steps(250_500_000n)).toEqual([
      expect.objectContaining({ label: `Approve ${TOKEN_SYMBOL}`, amount: `250.50 ${TOKEN_SYMBOL}`, note: undefined }),
    ]);
  });

  // The dialog leaves out what is done. The same name for both would leave out an approval that is still needed.
  it("is another step for another amount", () => {
    expect(steps(10n)[0].id).not.toBe(steps(20n)[0].id);
  });

  it("does without the server, which is the only one to know of open bids", async () => {
    useApiAccountOrders.mockReturnValue({ data: undefined });

    expect(await approved(5n)).toEqual([[CAMPAIGN, 5n]]);
  });
});

/** A new approval replaces the old one. Without them, a deposit would leave bids in the book that nobody can fill. */
describe("useApproval with open bids", () => {
  it("leaves enough for what is left of each of them", async () => {
    open(
      order({ maker: ME, side: "bid", price: 1.5, size: 100, remaining: 40 }),
      order({ maker: ME, side: "bid", price: 2, size: 10, cohortIndex: 1 })
    );

    expect(await approved(5_000_000n)).toEqual([[CAMPAIGN, 5_000_000n + 60_000_000n + 20_000_000n]]);
    expect(steps(5_000_000n)[0]).toMatchObject({
      amount: `85 ${TOKEN_SYMBOL}`,
      note: `80 ${TOKEN_SYMBOL} of it is for your open bids`,
    });
  });

  it("asks again when a payment would use up what a bid needs", () => {
    open(order({ maker: ME, side: "bid", price: 1.5, size: 100 }));
    allowance = 150_000_000n;

    expect(steps(0n)).toEqual([]);
    expect(steps(1n)).toHaveLength(1);
  });

  it("counts neither asks, which take no money, nor bids in other campaigns", async () => {
    open(order({ maker: ME, side: "ask" }), order({ maker: ME, side: "bid", campaignAddress: OTHER }));

    expect(await approved(5n)).toEqual([[CAMPAIGN, 5n]]);
  });

  it("finds the campaign however the server writes its address", async () => {
    open(order({ maker: ME, side: "bid", size: 1, price: 1, campaignAddress: CAMPAIGN.toLowerCase() as typeof CAMPAIGN }));

    expect(await approved(0n)).toEqual([[CAMPAIGN, 1_000_000n]]);
  });

  // 1 of 3 base units is a third. What the last fill takes is a whole one.
  it("rounds up", async () => {
    const bid = order({ maker: ME, side: "bid", remaining: 0.000001 });
    bid.fill.order = { ...bid.fill.order, shareAmount: "3", usdcAmount: "1" };
    open(bid);

    expect(await approved(0n)).toEqual([[CAMPAIGN, 1n]]);
  });
});
