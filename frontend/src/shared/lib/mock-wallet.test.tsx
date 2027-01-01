import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WalletProvider, useWallet } from "./mock-wallet";

/**
 * Every wallet-aware surface in the app renders off this one status, so the
 * order the conditions are checked in is the whole contract. The dangerous
 * mistake is reporting "connected" while the wallet sits on another chain:
 * signing then succeeds and the transaction lands somewhere the campaign
 * address means something else, or nothing at all.
 */
const { usePrivy, useAccount, useSwitchChain, useReadContract, login, connectWallet, logout, switchChain, end } =
  vi.hoisted(() => ({
    usePrivy: vi.fn(),
    useAccount: vi.fn(),
    useSwitchChain: vi.fn(),
    useReadContract: vi.fn(),
    login: vi.fn(),
    connectWallet: vi.fn(),
    logout: vi.fn(),
    switchChain: vi.fn(),
    end: vi.fn(),
  }));

vi.mock("@privy-io/react-auth", () => ({ usePrivy }));
vi.mock("@/lib/session", () => ({ sessions: { end } }));
vi.mock("wagmi", async (importOriginal) => ({
  ...(await importOriginal<typeof import("wagmi")>()),
  useAccount,
  useSwitchChain,
  useReadContract,
}));

const { activeChain } = await import("@/lib/config");
const { CONNECT_NOTE } = await import("@/shared/config");
const ADDRESS = "0x1234567890abcdef1234567890abcdef12345678" as const;

function renderWallet() {
  return renderHook(() => useWallet(), {
    wrapper: ({ children }) => <WalletProvider>{children}</WalletProvider>,
  });
}

/** wagmi's own useChainId never says this: it ignores every chain that the app has not configured. */
function onAnotherChain() {
  useAccount.mockReturnValue({ address: ADDRESS, isConnected: true, chainId: 1 });
}

beforeEach(() => {
  vi.clearAllMocks();
  usePrivy.mockReturnValue({ ready: true, authenticated: true, login, connectWallet, logout });
  useAccount.mockReturnValue({ address: ADDRESS, isConnected: true, chainId: activeChain.id });
  useSwitchChain.mockReturnValue({ switchChain });
  useReadContract.mockReturnValue({ data: undefined });
});

describe("WalletProvider status", () => {
  it("reports connected on the configured chain", () => {
    const { result } = renderWallet();

    expect(result.current.status).toBe("connected");
    expect(result.current.address).toBe(ADDRESS);
  });

  // Privy resolves its session asynchronously; before it does, the app knows
  // nothing — reporting "disconnected" would flash a connect button at a user
  // who is already signed in.
  it("reports connecting until the session has resolved", () => {
    usePrivy.mockReturnValue({ ready: false, authenticated: false, login, logout });

    expect(renderWallet().result.current.status).toBe("connecting");
  });

  it("reports disconnected when the session is not authenticated", () => {
    usePrivy.mockReturnValue({ ready: true, authenticated: false, login, logout });

    expect(renderWallet().result.current.status).toBe("disconnected");
  });

  // An authenticated Privy session does not guarantee a connected EOA — the two
  // can drift apart when a wallet is removed from the browser.
  it("reports disconnected when no wallet is attached to the session", () => {
    useAccount.mockReturnValue({ address: undefined, isConnected: false, chainId: undefined });

    expect(renderWallet().result.current.status).toBe("disconnected");
  });

  /**
   * The chain check comes last, after authentication is established. Checking
   * it earlier would report "wrong-network" to someone who has not connected
   * anything at all.
   */
  it("reports wrong-network for a connected wallet on another chain", () => {
    onAnotherChain();

    expect(renderWallet().result.current.status).toBe("wrong-network");
  });

  it("keeps the address available while on the wrong chain", () => {
    onAnotherChain();

    expect(renderWallet().result.current.address).toBe(ADDRESS);
  });

  // wagmi remembers the last wallet and gives its address at the very first render. The server has rendered the
  // page without it, so React would find a page that does not match and complain.
  it.each([
    ["the session has not resolved", { ready: false, authenticated: false }],
    ["nobody is signed in", { ready: true, authenticated: false }],
  ])("says no address as long as %s", (_, session) => {
    usePrivy.mockReturnValue({ ...session, login, logout });
    useReadContract.mockReturnValue({ data: 5_000_000n });

    const { address, tokenBalance } = renderWallet().result.current;

    expect(address).toBeUndefined();
    expect(tokenBalance).toBeUndefined();
  });
});

describe("WalletProvider balance", () => {
  it("converts the raw balance out of base units", () => {
    useReadContract.mockReturnValue({ data: 1_250_500_000n });

    expect(renderWallet().result.current.tokenBalance).toBe(1250.5);
  });

  // Undefined is not zero: a balance that has not loaded must not be rendered
  // as an empty wallet, or a deposit form would reject every amount.
  it("leaves the balance undefined until the read resolves", () => {
    useReadContract.mockReturnValue({ data: undefined });

    expect(renderWallet().result.current.tokenBalance).toBeUndefined();
  });

  it("reports a genuinely empty balance as zero", () => {
    useReadContract.mockReturnValue({ data: 0n });

    expect(renderWallet().result.current.tokenBalance).toBe(0);
  });
});

describe("WalletProvider actions", () => {
  it("logs in somebody who has no session", () => {
    usePrivy.mockReturnValue({ ready: true, authenticated: false, login, connectWallet, logout });

    renderWallet().result.current.connect();

    expect(login).toHaveBeenCalledTimes(1);
    expect(connectWallet).not.toHaveBeenCalled();
  });

  // The session outlives the wallet: one that is locked, or was told to forget the site, shows no account. Privy
  // ignores a login then, and "Connect wallet" did nothing at all.
  it("asks for the wallet alone when the session is still there", () => {
    useAccount.mockReturnValue({ address: undefined, isConnected: false, chainId: undefined });

    renderWallet().result.current.connect();

    expect(connectWallet).toHaveBeenCalledWith({ description: CONNECT_NOTE });
    expect(login).not.toHaveBeenCalled();
  });

  it("ends the session", () => {
    renderWallet().result.current.disconnect();

    expect(logout).toHaveBeenCalledTimes(1);
  });

  // Whoever disconnects on a computer that others use does not expect to leave a key to their comments there.
  it("signs the account out of the comments too", () => {
    renderWallet().result.current.disconnect();

    expect(end).toHaveBeenCalledWith(ADDRESS);
  });

  it("switches to the configured chain, not merely away from the current one", () => {
    onAnotherChain();
    const { result } = renderWallet();

    result.current.switchNetwork();

    expect(switchChain).toHaveBeenCalledWith({ chainId: activeChain.id });
  });
});

describe("useWallet", () => {
  // Without the guard the hook returns null and every consumer crashes on
  // property access, far from the missing provider that caused it.
  it("refuses to run outside a provider", () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});

    expect(() => renderHook(() => useWallet())).toThrow(/must be used within WalletProvider/);

    error.mockRestore();
  });
});
