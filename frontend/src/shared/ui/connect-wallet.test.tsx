import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { WalletView, WalletStatus } from "@/shared/lib/mock-wallet";
import { ConnectWallet } from "./connect-wallet";

/**
 * A four-state machine rendered in the header on every page. It takes its state
 * as a prop rather than reading a hook, which is what makes it testable without
 * standing up Privy or wagmi — the tests below are the payoff for that design.
 *
 * The state that matters most is "wrong-network": if it renders like a normal
 * connected wallet, the user transacts on the wrong chain.
 */
function wallet(status: WalletStatus, overrides: Partial<WalletView> = {}): WalletView {
  return {
    status,
    address: "0x1234567890abcdef1234567890abcdef12345678",
    connect: vi.fn(),
    disconnect: vi.fn(),
    switchNetwork: vi.fn(),
    ...overrides,
  };
}

describe("ConnectWallet", () => {
  it("offers to connect while disconnected", async () => {
    const user = userEvent.setup();
    const connect = vi.fn();
    render(<ConnectWallet wallet={wallet("disconnected", { connect })} />);

    await user.click(screen.getByRole("button", { name: "Connect wallet" }));

    expect(connect).toHaveBeenCalledTimes(1);
  });

  it("blocks a second attempt while connecting", async () => {
    const user = userEvent.setup();
    const connect = vi.fn();
    render(<ConnectWallet wallet={wallet("connecting", { connect })} />);

    const button = screen.getByRole("button", { name: "Connecting" });
    expect(button).toBeDisabled();

    await user.click(button);
    expect(connect).not.toHaveBeenCalled();
  });

  // The wrong chain must never be mistakable for a working connection: the
  // control names the network it will switch to and does the switch itself.
  it("offers the network switch on the wrong chain", async () => {
    const user = userEvent.setup();
    const switchNetwork = vi.fn();
    render(<ConnectWallet wallet={wallet("wrong-network", { switchNetwork })} />);

    const button = screen.getByRole("button", { name: /^Switch to / });
    await user.click(button);

    expect(switchNetwork).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  async function openMenu(overrides: Partial<WalletView> = {}) {
    const user = userEvent.setup();
    render(<ConnectWallet wallet={wallet("connected", overrides)} />);
    await user.click(screen.getByRole("button"));
    return user;
  }

  it("shows the shortened account, and leads to the profile from its menu", async () => {
    await openMenu();

    expect(screen.getByRole("button", { name: /0x1234…5678/ })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "My profile" })).toHaveAttribute("href", "/profile/me");
  });

  // A connected session whose address has not arrived yet still needs a menu to leave by.
  it("falls back to a generic label when the address is missing", async () => {
    const disconnect = vi.fn();
    const user = await openMenu({ address: undefined, disconnect });

    expect(screen.getByRole("button", { name: "Wallet" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Disconnect wallet" }));
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("keeps the ways to act on the account out of sight until the menu is opened", async () => {
    render(<ConnectWallet wallet={wallet("connected")} />);

    expect(screen.queryByRole("button", { name: "Disconnect wallet" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });

  it("copies the whole address, not the shortened one", async () => {
    const user = await openMenu();

    await user.click(screen.getByRole("button", { name: /^Copy address/ }));

    expect(await navigator.clipboard.readText()).toBe("0x1234567890abcdef1234567890abcdef12345678");
  });
});
