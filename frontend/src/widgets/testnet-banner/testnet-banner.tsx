"use client";

import { Container } from "@/shared/ui";
import { CHAIN_NAME, IS_TESTNET, TOKEN_SYMBOL } from "@/shared/config";
import { TestUsdcDialog, useTestUsdc } from "@/features/test-usdc/test-usdc";

/**
 * Persistent, honest testnet notice. Rendered only when the app targets a testnet.
 */
export function TestnetBanner() {
  return IS_TESTNET ? <Banner /> : null;
}

function Banner() {
  const testUsdc = useTestUsdc();
  return (
    <div className="bg-warning-soft">
      <Container className="flex h-8 items-center justify-center gap-3 text-xs text-warning">
        <span className="truncate">
          Testnet<span className="max-sm:hidden"> on {CHAIN_NAME}</span>. Funds here have no value.
        </span>
        <button type="button" onClick={testUsdc.tx.open} className="shrink-0 underline underline-offset-2 hover:opacity-80">
          Get {TOKEN_SYMBOL}
        </button>
      </Container>
      <TestUsdcDialog {...testUsdc} />
    </div>
  );
}
