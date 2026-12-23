import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Cohort } from "@/entities/campaign";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import type { OrderTicketProps } from "./order-ticket";
import { SellTicket } from "./sell-ticket";
import { CAMPAIGN } from "./test-helpers";

/** The ticket itself is tested on its own. What matters here is which round it sells from. */
let status: WalletStatus;
const { useLiveOrders } = vi.hoisted(() => ({ useLiveOrders: vi.fn() }));

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status }) }));
vi.mock("./use-live-orders", () => ({ useLiveOrders }));
vi.mock("./take-order", () => ({ useTakeOrder: () => ({ take() {}, dialog: null }) }));
vi.mock("./order-ticket", () => ({
  OrderTicket: ({ side, round, currentRound, yourShares, children }: OrderTicketProps) => (
    <>
      <p data-testid="ticket">{JSON.stringify({ side, round, currentRound, yourShares })}</p>
      {children}
    </>
  ),
}));

const round = (index: number, yourShares: number): Cohort => ({
  campaignAddress: CAMPAIGN,
  index,
  formedAt: "",
  totalShares: 1000,
  returned: 0,
  yourShares,
  yourClaimable: 0,
});
const ticket = () => JSON.parse(screen.getByTestId("ticket").textContent!);

beforeEach(() => {
  status = "connected";
  useLiveOrders.mockReturnValue({ orders: [], onTaken() {} });
});

describe("SellTicket", () => {
  it("sells from the newest round that the viewer has shares of, or from another of those", async () => {
    const user = userEvent.setup();
    render(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40), round(2, 0), round(3, 1), round(4, 0)]} />);
    expect(ticket()).toEqual({ side: "ask", round: 3, currentRound: 4, yourShares: 1 });

    await user.click(screen.getByRole("combobox", { name: "Shares of" }));
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Round 3, 1 share", "Round 1, 40 shares"]);
    await user.click(screen.getByRole("option", { name: /Round 1/ }));

    expect(ticket()).toMatchObject({ round: 1, yourShares: 40 });
    // An order of the viewer in round 1 is no reason against one in round 3.
    expect(useLiveOrders).toHaveBeenLastCalledWith(CAMPAIGN, 1);
  });

  it.each([
    ["connected", "No shares to sell"],
    ["disconnected", "Sell your shares"],
  ] as const)("explains where shares come from (%s)", (current, title) => {
    status = current;
    render(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 0)]} />);

    expect(screen.getByRole("heading")).toHaveTextContent(title);
    expect(screen.queryByTestId("ticket")).not.toBeInTheDocument();
  });
});
