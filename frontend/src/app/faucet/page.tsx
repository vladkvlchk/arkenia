"use client";

import { AddressChip, Button, Card, Page, PageTitle } from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { CHAIN_NAME, TOKEN_ADDRESS } from "@/shared/config";
import { TransactionDialog } from "@/entities/transaction";
import { TestUsdcFacts, useTestUsdc } from "@/features/test-usdc/test-usdc";

/** The window "Get test USDC" as a page, for links from elsewhere. */
export default function FaucetPage() {
  const wallet = useWallet();
  const { tx, step } = useTestUsdc();

  return (
    <Page>
      <div className="mx-auto max-w-[480px]">
        <PageTitle>Get test USDC</PageTitle>
        <p className="mt-3 text-[15px] leading-6 text-ink-subtle">
          Deposit, take profit and trade on {CHAIN_NAME} without real money.
        </p>
        <Card className="mt-8 flex flex-col gap-5 p-5 sm:p-6">
          <TestUsdcFacts />
          {wallet.status === "connected" ? (
            <Button size="xl" onClick={() => tx.start(step)}>
              {step.label}
            </Button>
          ) : wallet.status === "wrong-network" ? (
            <Button size="xl" onClick={wallet.switchNetwork}>
              Switch to {CHAIN_NAME}
            </Button>
          ) : (
            <Button size="xl" onClick={wallet.connect} loading={wallet.status === "connecting"}>
              Connect wallet
            </Button>
          )}
        </Card>
        <p className="mt-5 flex flex-wrap items-center gap-x-2 text-sm text-ink-subtle">
          Your wallet does not show it? Add the token
          <AddressChip address={TOKEN_ADDRESS} />
        </p>
      </div>
      <TransactionDialog tx={tx} title={step.label} steps={[step]} />
    </Page>
  );
}
