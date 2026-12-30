"use client";

import { Button, Card, Figure, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { useTransaction } from "@/entities/transaction";
import type { Cohort } from "@/entities/campaign";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtMoney, sumTokens } from "@/shared/lib/format";
import { ClaimDialog } from "./claim-dialog";

interface PositionCardProps {
  address: `0x${string}`;
  campaignName: string;
  /** This and the next: undefined until the network has said it. */
  refundable?: number;
  rounds?: Cohort[];
  /** Profit that belongs to no round any more: see ClaimDialog. */
  accrued: number;
}

/** What the person has in this campaign: money that waits, money at work, and profit to take. */
export function PositionCard({ address, campaignName, refundable, rounds, accrued }: PositionCardProps) {
  const wallet = useWallet();
  const tx = useTransaction();
  const shares = rounds && sumTokens(rounds.map((r) => r.yourShares));
  const claimable = rounds && sumTokens([accrued, ...rounds.map((r) => r.yourClaimable)]);
  const unknown = <Figure zero>—</Figure>;

  return (
    <Card className="p-5">
      <h2 className="font-sans text-large text-ink">Your position</h2>
      {wallet.status === "disconnected" ? (
        <>
          <p className="mt-1.5 text-sm leading-[19px] text-ink-muted">
            Connect a wallet to see your deposits, shares and what you can claim.
          </p>
          <Button variant="outline" size="md" className="mt-2.5 h-9 w-full" onClick={wallet.connect}>
            Connect wallet
          </Button>
        </>
      ) : (
        <>
          <Summary className="mt-3 space-y-2">
            <SummaryRow label="Refundable">
              {refundable === undefined ? unknown : <TokenAmount value={refundable} />}
            </SummaryRow>
            <SummaryRow label="Shares">{shares === undefined ? unknown : fmtMoney(shares)}</SummaryRow>
            <SummaryRow label="Claimable">
              {claimable === undefined ? unknown : <TokenAmount value={claimable} />}
            </SummaryRow>
          </Summary>
          {!!claimable && (
            <Button size="lg" className="mt-4 w-full" onClick={tx.open}>
              Claim profit
            </Button>
          )}
        </>
      )}
      <ClaimDialog tx={tx} address={address} campaignName={campaignName} rounds={rounds ?? []} accrued={accrued} />
    </Card>
  );
}
