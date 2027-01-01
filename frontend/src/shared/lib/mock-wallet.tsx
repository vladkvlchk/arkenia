"use client";

import { createContext, useContext, useMemo } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useAccount, useReadContract, useSwitchChain } from "wagmi";
import { formatUnits } from "viem";
import { CONNECT_NOTE } from "@/shared/config";
import { activeChain } from "@/lib/config";
import { tokenContract } from "@/lib/contracts";
import { sessions } from "@/lib/session";

/**
 * Real wallet session, exposed as the WalletView shape the UI already consumes.
 * (Filename kept for import stability; this is no longer a mock.) Backed by Privy for
 * login/logout and wagmi for account/chain/balance.
 */
export type WalletStatus = "disconnected" | "connecting" | "wrong-network" | "connected";

export interface WalletView {
  status: WalletStatus;
  /** Only once somebody is known to be connected, on whatever network. */
  address?: `0x${string}`;
  /** Display balance of the fundraising token, already formatted units. */
  tokenBalance?: number;
  connect: () => void;
  disconnect: () => void;
  switchNetwork: () => void;
}

const WalletContext = createContext<WalletView | null>(null);

export function WalletProvider({ children }: { children: React.ReactNode }) {
  const { ready, authenticated, login, connectWallet, logout } = usePrivy();
  // The chain of the wallet itself. useChainId stays on ours when the wallet is on one we have not configured.
  const { address, isConnected, chainId } = useAccount();
  const { switchChain } = useSwitchChain();

  const { data: balance } = useReadContract({
    ...tokenContract,
    functionName: "balanceOf",
    args: address ? [address] : undefined,
    query: { enabled: !!address, refetchInterval: 15_000 },
  });

  const value = useMemo<WalletView>(() => {
    let status: WalletStatus;
    if (!ready) status = "connecting";
    else if (!authenticated || !isConnected || !address) status = "disconnected";
    else if (chainId !== undefined && chainId !== activeChain.id) status = "wrong-network";
    else status = "connected";

    // The browser remembers the last wallet, and says so before anyone has checked that it is still there. The
    // server cannot know of it, so a page that showed it at once would not match what the server has sent.
    const isKnown = status === "connected" || status === "wrong-network";
    return {
      status,
      address: isKnown ? address : undefined,
      tokenBalance: isKnown && balance !== undefined ? Number(formatUnits(balance as bigint, 6)) : undefined,
      // The session outlives the wallet, which may be locked or told to forget the site. Privy ignores a login then.
      connect: () => (authenticated ? connectWallet({ description: CONNECT_NOTE }) : login()),
      disconnect: () => {
        if (address) sessions.end(address);
        void logout();
      },
      switchNetwork: () => switchChain({ chainId: activeChain.id }),
    };
  }, [ready, authenticated, isConnected, address, chainId, balance, login, connectWallet, logout, switchChain]);

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function useWallet(): WalletView {
  const ctx = useContext(WalletContext);
  if (!ctx) throw new Error("useWallet must be used within WalletProvider");
  return ctx;
}
