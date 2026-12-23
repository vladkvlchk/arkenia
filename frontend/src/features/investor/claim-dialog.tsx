"use client";

import { Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, type Transaction } from "@/entities/transaction";
import type { Cohort } from "@/entities/campaign";
import { useClaim } from "@/lib/hooks/campaign";
import { fmtCount, fmtMoney, sumTokens } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

interface ClaimDialogProps {
  tx: Transaction;
  address: `0x${string}`;
  campaignName: string;
  /** One transaction takes the profit from all of them. */
  rounds: Pick<Cohort, "index" | "yourShares" | "yourClaimable">[];
  /** What shares had earned when they changed hands. It belongs to no round, and every claim brings it along. */
  accrued: number;
}

export function ClaimDialog({ tx, address, campaignName, accrued, ...props }: ClaimDialogProps) {
  const claim = useClaim();
  const rounds = props.rounds.filter((r) => r.yourClaimable);
  const fromRounds = sumTokens(rounds.map((r) => r.yourClaimable ?? 0));
  const total = sumTokens([fromRounds, accrued]);
  const amount = `${fmtMoney(total)} ${TOKEN_SYMBOL}`;

  return (
    <TransactionDialog
      tx={tx}
      title="Claim profit"
      disabled={total <= 0}
      steps={[
        {
          label: "Claim",
          noun: "Claim",
          about: `${amount} from ${campaignName}`,
          result: `${amount} is in your wallet.`,
          send: () => claim(address, rounds.map((r) => r.index)),
        },
      ]}
    >
      <Summary>
        {rounds.length > 0 && (
          <>
            <SummaryRow label={rounds.length === 1 ? "Round" : "Rounds"}>
              {rounds.length === 1 ? `Round ${rounds[0].index}` : fmtCount(rounds.length, "round")}
            </SummaryRow>
            <SummaryRow label="Your shares">{fmtMoney(sumTokens(rounds.map((r) => r.yourShares ?? 0)))}</SummaryRow>
            <SummaryRow label="Claimable">
              <TokenAmount value={fromRounds} />
            </SummaryRow>
          </>
        )}
        {accrued > 0 && (
          <SummaryRow label="From shares you traded">
            <TokenAmount value={accrued} />
          </SummaryRow>
        )}
      </Summary>
      <Summary className="border-t border-line pt-5">
        <SummaryRow label="You receive" large>
          {amount}
        </SummaryRow>
      </Summary>
    </TransactionDialog>
  );
}
