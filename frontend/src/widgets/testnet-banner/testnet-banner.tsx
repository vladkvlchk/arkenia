import Link from "next/link";
import { CHAIN_NAME, IS_TESTNET, TOKEN_SYMBOL } from "@/shared/config";

/**
 * Persistent, honest testnet notice. Rendered only when the app targets a testnet.
 */
export function TestnetBanner() {
  if (!IS_TESTNET) return null;

  return (
    <div className="border-b border-warning/15 bg-warning-soft">
      <div className="mx-auto flex h-8 max-w-6xl items-center justify-center gap-3 px-4 text-xs text-warning">
        <span className="truncate">
          <span className="font-medium">Testnet</span>
          <span className="max-sm:hidden"> on {CHAIN_NAME}</span>. Funds here have no value.
        </span>
        <Link href="/faucet" className="shrink-0 font-medium underline underline-offset-2 hover:opacity-80">
          Get {TOKEN_SYMBOL}
        </Link>
      </div>
    </div>
  );
}
