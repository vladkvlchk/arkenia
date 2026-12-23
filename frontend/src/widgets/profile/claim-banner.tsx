"use client";

import { Button, Card, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, useTransaction, type Step } from "@/entities/transaction";
import { fmtCount, fmtMoney, sumTokens } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import { useClaim } from "@/lib/hooks/campaign";
import type { Holding } from "./holding";

/** All the profit that waits, in all campaigns. The contracts know nothing of each other, so each needs a transaction. */
export function ClaimBanner({ holdings }: { holdings: Holding[] }) {
  const claim = useClaim();
  const tx = useTransaction();
  const waiting = holdings.filter((h) => h.claimable > 0).sort((a, b) => b.claimable - a.claimable);
  const total = sumTokens(waiting.map((h) => h.claimable));

  // Those that are claimed already leave `holdings` a moment later than they are done.
  const left = waiting.filter((h) => !tx.done.some((step) => step.id === h.address));
  const steps = left.map((h, i): Step => {
    const amount = `${fmtMoney(h.claimable)} ${TOKEN_SYMBOL}`;
    const isLast = i === left.length - 1;
    const isOnly = isLast && i === 0 && tx.done.length === 0;
    return {
      id: h.address,
      label: isOnly ? "Claim" : `Claim from ${h.name}`,
      amount,
      noun: "Claim",
      about: `${amount} from ${h.name}`,
      result: isOnly ? `${amount} is in your wallet.` : isLast ? "All of your profit is in your wallet." : undefined,
      send: () => claim(h.address, h.rounds.filter((r) => r.yourClaimable > 0).map((r) => r.index)),
    };
  });

  return (
    <>
      {total > 0 && (
        <Card className="mt-10 flex flex-wrap items-center justify-between gap-x-8 gap-y-4 p-5">
          <div className="min-w-0">
            <h2 className="font-sans text-[16.4px] leading-[22px] text-ink">Profit ready to claim</h2>
            <p className="mt-2 text-[15px] leading-5 text-ink-subtle [overflow-wrap:anywhere]">
              From {waiting.length === 1 ? waiting[0].name : `${fmtCount(waiting.length, "campaign")}, one transaction for each`}
            </p>
          </div>
          <div className="flex items-center gap-8 max-sm:w-full max-sm:justify-between">
            <TokenAmount value={total} className="text-large text-ink" />
            <Button onClick={tx.open}>{waiting.length === 1 ? "Claim" : "Claim all"}</Button>
          </div>
        </Card>
      )}
      <TransactionDialog tx={tx} title="Claim profit" steps={steps} disabled={steps.length === 0}>
        <Summary>
          <SummaryRow label={left.length === 1 ? "Campaign" : "Campaigns"}>
            {left.length === 1 ? left[0].name : left.length}
          </SummaryRow>
          <SummaryRow label="You receive" large>
            <TokenAmount value={sumTokens(left.map((h) => h.claimable))} />
          </SummaryRow>
        </Summary>
      </TransactionDialog>
    </>
  );
}
