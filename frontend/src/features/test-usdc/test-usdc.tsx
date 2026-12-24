"use client";

import { useBalance } from "wagmi";
import { Notice, Summary, SummaryRow } from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtMoney, fmtNum } from "@/shared/lib/format";
import { CHAIN_NAME, TEST_ETH_URL, TOKEN_SYMBOL } from "@/shared/config";
import { useTokenActions } from "@/lib/hooks/campaign";
import { TransactionDialog, useTransaction, type Step, type Transaction } from "@/entities/transaction";

/** What the test token gives away for one request: FAUCET_AMOUNT in contracts/TestUSDC.sol. */
const AMOUNT = `${fmtNum(10_000)} ${TOKEN_SYMBOL}`;

/** Money without value, for trying everything on the test network. */
export function useTestUsdc() {
  const tx = useTransaction();
  const { faucet } = useTokenActions();
  const step: Step = {
    label: `Get ${AMOUNT}`,
    noun: "Request for test USDC",
    about: AMOUNT,
    result: `${AMOUNT} are in your wallet. They have no value outside this testnet.`,
    send: faucet,
  };
  return { tx, step };
}

export function TestUsdcDialog({ tx, step }: { tx: Transaction; step: Step }) {
  return (
    <TransactionDialog tx={tx} title="Get test USDC" steps={[step]} back={null}>
      <TestUsdcFacts />
    </TransactionDialog>
  );
}

export function TestUsdcFacts() {
  const { address, tokenBalance } = useWallet();
  const { data: eth } = useBalance({ address });

  return (
    <>
      {tokenBalance !== undefined && (
        <Summary>
          <SummaryRow label="Your balance" large>
            {fmtMoney(tokenBalance)} {TOKEN_SYMBOL}
          </SummaryRow>
        </Summary>
      )}
      <Notice title="Test tokens have no real value">They work only on the {CHAIN_NAME} testnet.</Notice>
      {/* A wallet without ETH can only decline the request, and its owner would not know why. */}
      {eth?.value === 0n && (
        <p className="text-sm leading-[19px] text-ink-subtle">
          Your wallet needs a little ETH on {CHAIN_NAME} to pay the network fee.{" "}
          <a
            href={TEST_ETH_URL}
            target="_blank"
            rel="noreferrer"
            className="text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-ink"
          >
            Get test ETH
          </a>
        </p>
      )}
    </>
  );
}
