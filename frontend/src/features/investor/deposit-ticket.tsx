"use client";

import { useState } from "react";
import { parseUnits } from "viem";
import { Button, Card, Figure, Notice, NumberInput, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, useApproval, useTransaction } from "@/entities/transaction";
import { useWallet } from "@/shared/lib/mock-wallet";
import { useCampaignActions } from "@/lib/hooks/campaign";
import { fmtMoney } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

interface DepositTicketProps {
  address: `0x${string}`;
  campaignName: string;
  /** What this person has in the pool already. Undefined until the network has said it. */
  refundable?: number;
  /** The creator has closed the pool: it takes no new deposits. */
  closed: boolean;
}

/** Money goes into the pool. The amount is reviewed in a dialog before anything is signed. */
export function DepositTicket({ address, campaignName, refundable, closed }: DepositTicketProps) {
  const { tokenBalance } = useWallet();
  const { deposit } = useCampaignActions(address);
  const approval = useApproval(address);
  const tx = useTransaction();
  const [amount, setAmount] = useState("");

  const parsed = parseFloat(amount) || 0;
  const base = parseUnits(amount || "0", 6);
  const error =
    tokenBalance !== undefined && parsed > tokenBalance
      ? `Exceeds your balance of ${fmtMoney(tokenBalance)} ${TOKEN_SYMBOL}`
      : undefined;

  return (
    <>
      {closed ? (
        <Card className="p-5">
          <h2 className="font-sans text-base text-ink">This campaign is closed</h2>
          <p className="mt-1 text-sm text-ink-subtle">
            The creator closed its pool, so it takes no new deposits. Money you already have there is still yours: take
            it back under Refund. Claims and the premarket work as before.
          </p>
        </Card>
      ) : (
        <Card className="space-y-4 p-5">
          <NumberInput
            label={`Deposit ${TOKEN_SYMBOL}`}
            value={amount}
            onChange={setAmount}
            max={tokenBalance}
            note={tokenBalance !== undefined && `Balance: ${fmtMoney(tokenBalance)} ${TOKEN_SYMBOL}`}
            error={error}
          />
          <Button size="lg" className="w-full" disabled={parsed <= 0 || !!error} onClick={tx.open}>
            Deposit
          </Button>
        </Card>
      )}

      {/* Outside of the choice above: the pool may be closed while a deposit is on its way. */}
      <TransactionDialog
        tx={tx}
        title="Deposit"
        disabled={closed || parsed <= 0 || !!error}
        steps={[
          ...approval(base),
          {
            label: "Confirm deposit",
            noun: "Deposit",
            about: `${amount} ${TOKEN_SYMBOL} to ${campaignName}`,
            result: `${amount} ${TOKEN_SYMBOL} is in the pool and stays refundable until it is sent to work.`,
            send: () => deposit(base),
            onDone: () => setAmount(""),
          },
        ]}
        notice={
          closed ? (
            <Notice tone="warning" title="This campaign is closed">
              The creator has just closed its pool, so it takes no new deposits. Your money is still in your wallet.
            </Notice>
          ) : (
            <Notice tone="warning" title="Refundable only until it is sent to work">
              You can take it back 1:1 until then. The creator can send it to work at any moment, and from then on it is
              in their hands. Nothing obliges them to pay anything back.
            </Notice>
          )
        }
      >
        <Summary>
          <SummaryRow label="Campaign">{campaignName}</SummaryRow>
          <SummaryRow label="Amount" large>
            <TokenAmount value={parsed} />
          </SummaryRow>
          <SummaryRow label="Your pool balance after">
            {refundable === undefined ? <Figure zero>—</Figure> : <TokenAmount value={refundable + parsed} />}
          </SummaryRow>
        </Summary>
      </TransactionDialog>
    </>
  );
}
