import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ApiOrder } from "@/lib/api/client";
import type { WalletView } from "@/shared/lib/mock-wallet";
import { MarketOrders } from "./market-orders";

// The list of other makers' orders. Taking one happens in FillDialog: see fill-dialog.test.tsx.

let wallet: WalletView;

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => wallet }));

const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
const MAKER = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;
const TAKER = "0x1234567890abcdef1234567890abcdef12345678" as const;

function order(overrides: Partial<ApiOrder> = {}): ApiOrder {
  const side = overrides.side ?? "ask";
  return {
    id: "order-1",
    campaignAddress: CAMPAIGN,
    cohortIndex: 2,
    side,
    price: 1.5,
    size: 100,
    filled: 0,
    remaining: 100,
    status: "live",
    maker: MAKER,
    placedAt: "2026-09-01T10:00:00.000Z",
    deadline: "2026-09-08T10:00:00.000Z",
    fill: {
      order: {
        maker: MAKER,
        isSell: side === "ask",
        cohortId: "2",
        shareAmount: "100000000",
        usdcAmount: "150000000",
        nonce: "42",
        deadline: "1788000000",
      },
      signature: "0xsignature" as `0x${string}`,
    },
    ...overrides,
  };
}

const onTake = vi.fn();

function renderOrders(props: Partial<React.ComponentProps<typeof MarketOrders>> = {}) {
  return render(<MarketOrders orders={[order()]} onTake={onTake} {...props} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  wallet = {
    status: "connected",
    address: TAKER,
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
  };
});

describe("MarketOrders listing", () => {
  it("explains the empty book rather than showing a bare table", () => {
    renderOrders({ orders: [] });

    expect(screen.getByText("No orders from other makers")).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  // The verb has to match what the taker does, not what the maker did: an ask
  // is someone selling, so taking it is buying.
  it("labels the action from the taker's side", () => {
    renderOrders({ orders: [order({ id: "a", side: "ask" }), order({ id: "b", side: "bid" })] });

    expect(screen.getByRole("button", { name: "Buy" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sell" })).toBeInTheDocument();
  });

  it("opens the chosen order", async () => {
    const user = userEvent.setup();
    const ask = order({ id: "a", side: "ask" });
    renderOrders({ orders: [ask, order({ id: "b", side: "bid" })] });

    await user.click(screen.getByRole("button", { name: "Buy" }));

    expect(onTake).toHaveBeenCalledWith(ask);
  });

  it("cannot be filled without a connected wallet", () => {
    wallet = { ...wallet, status: "disconnected", address: undefined };
    renderOrders();

    expect(screen.getByRole("button", { name: "Buy" })).toBeDisabled();
  });
});
