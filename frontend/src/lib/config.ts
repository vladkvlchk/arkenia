import { http } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";
import { createConfig } from "@privy-io/wagmi";
import { FACTORY_ADDRESS as FACTORY, TOKEN_ADDRESS as TOKEN } from "@/shared/config";

// Target chain, driven by env. Defaults to Base mainnet so the production app is unaffected
// when the var is absent. Set NEXT_PUBLIC_CHAIN_ID=84532 for the Base Sepolia testnet deploy.
const CHAIN_ID = Number(process.env.NEXT_PUBLIC_CHAIN_ID || base.id);
export const activeChain = CHAIN_ID === baseSepolia.id ? baseSepolia : base;

// The same addresses as everywhere on the site, as viem wants them.
export const FACTORY_ADDRESS = FACTORY as `0x${string}`;
export const TOKEN_ADDRESS = TOKEN as `0x${string}`;

// NEXT_PUBLIC_RPC_URL is the chain-agnostic name; NEXT_PUBLIC_BASE_RPC_URL kept for back-compat.
const rpcUrl = process.env.NEXT_PUBLIC_RPC_URL || process.env.NEXT_PUBLIC_BASE_RPC_URL;

const chains = [activeChain] as const;

export const wagmiConfig = createConfig({
  chains,
  // Only `activeChain` is registered in `chains`, but wagmi's union type wants a transport
  // per possible id. The active chain uses our env RPC; the other falls back to its public default.
  transports: {
    [base.id]: http(activeChain.id === base.id ? rpcUrl : undefined),
    [baseSepolia.id]: http(activeChain.id === baseSepolia.id ? rpcUrl : undefined),
  },
});
