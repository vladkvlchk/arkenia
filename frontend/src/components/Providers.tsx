"use client";

import { PrivyProvider } from "@privy-io/react-auth";
import { WagmiProvider } from "@privy-io/wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { wagmiConfig, activeChain } from "@/lib/config";
import { useTheme } from "@/shared/lib/theme";

// Polls on-chain reads so the UI reflects state a few seconds after any action.
const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchInterval: 10_000, staleTime: 5_000 } },
});

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <Privy>
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={wagmiConfig}>{children}</WagmiProvider>
      </QueryClientProvider>
    </Privy>
  );
}

/**
 * On its own, because it follows the theme. WagmiProvider forgets who is connected whenever it renders, so nothing
 * that changes may stand around it.
 */
function Privy({ children }: { children: React.ReactNode }) {
  const { dark } = useTheme();
  return (
    <PrivyProvider
      appId={process.env.NEXT_PUBLIC_PRIVY_APP_ID!}
      config={{
        defaultChain: activeChain,
        supportedChains: [activeChain],
        loginMethods: ["wallet"],
        // The window that connects a wallet is Privy's own. Its words are set here, its colours in globals.css.
        appearance: {
          theme: dark ? "dark" : "light",
          landingHeader: "Connect wallet",
          loginMessage: "We only see your address and never ask for your seed phrase.",
          // Those that this browser has come first.
          walletList: ["detected_ethereum_wallets", "metamask", "coinbase_wallet", "wallet_connect_qr", "wallet_connect"],
        },
      }}
    >
      {children}
    </PrivyProvider>
  );
}
