import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WalletStatus } from "@/shared/lib/mock-wallet";
import type { OrderTicketProps } from "./order-ticket";
import { SellTicket } from "./sell-ticket";
import { CAMPAIGN, round } from "./test-helpers";

/** The ticket itself is tested on its own. What matters here is which round it sells from. */
let status: WalletStatus;
const { useLiveOrders } = vi.hoisted(() => ({ useLiveOrders: vi.fn() }));

vi.mock("@/shared/lib/mock-wallet", () => ({ useWallet: () => ({ status }) }));
vi.mock("./use-live-orders", () => ({ useLiveOrders }));
vi.mock("./take-order", () => ({ useTakeOrder: () => ({ take() {}, dialog: null }) }));
vi.mock("./order-ticket", () => ({
  OrderTicket: ({ side, round, rounds, children }: OrderTicketProps) => (
    <>
      <p data-testid="ticket">{JSON.stringify({ side, round: round.index, of: rounds.length })}</p>
      {children}
    </>
  ),
}));

const ticket = () => JSON.parse(screen.getByTestId("ticket").textContent!);
const options = async (user: ReturnType<typeof userEvent.setup>) => {
  await user.click(screen.getByRole("combobox", { name: "Shares of" }));
  return screen.getAllByRole("option").map((o) => o.textContent);
};

beforeEach(() => {
  status = "connected";
  useLiveOrders.mockReturnValue({ onTaken() {} });
});

describe("SellTicket", () => {
  it("sells from the newest round that the viewer has shares of, or from another of those", async () => {
    const user = userEvent.setup();
    render(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40), round(2, 0), round(3, 1), round(4, 0)]} />);
    expect(ticket()).toEqual({ side: "ask", round: 3, of: 4 });

    expect(await options(user)).toEqual(["Round 3, 1 share", "Round 1, 40 shares"]);
    await user.click(screen.getByRole("option", { name: /Round 1/ }));

    expect(ticket()).toMatchObject({ round: 1 });
    // An order of the viewer in round 1 is no reason against one in round 3.
    expect(useLiveOrders).toHaveBeenLastCalledWith(CAMPAIGN, 1);
  });

  /** What has been typed, and may be about to be signed, was meant for the round that is shown. */
  it("does not move on to another round by itself", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40), round(2, 5)]} />);

    rerender(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40), round(2, 5), round(3, 7)]} />);
    expect(ticket()).toMatchObject({ round: 2, of: 3 });

    // Somebody has bought all of them.
    rerender(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40), round(2, 0), round(3, 7)]} />);
    expect(ticket()).toMatchObject({ round: 2 });
    expect(await options(user)).toEqual(["Round 3, 7 shares", "Round 2, 0 shares", "Round 1, 40 shares"]);
  });

  it("closes when the last share is sold", () => {
    const { rerender } = render(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 40)]} />);

    rerender(<SellTicket campaign={CAMPAIGN} rounds={[round(1, 0)]} />);

    expect(screen.getByRole("heading")).toHaveTextContent("No shares to sell");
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
