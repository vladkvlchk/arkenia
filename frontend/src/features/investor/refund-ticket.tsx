"use client";

import { useState } from "react";
import { parseUnits } from "viem";
import { Button, Card, Figure, Notice, NumberInput, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, useTransaction } from "@/entities/transaction";
import { useCampaignActions } from "@/lib/hooks/campaign";
import { fmtMoney } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

interface RefundTicketProps {
  address: `0x${string}`;
  campaignName: string;
  /** Undefined until the network has said it, and without a wallet. */
  refundable?: number;
}

/** Money that still waits in the pool goes back to the wallet, 1:1. */
export function RefundTicket({ address, campaignName, refundable }: RefundTicketProps) {
  const { refund } = useCampaignActions(address);
  const tx = useTransaction();
  const [amount, setAmount] = useState("");

  const parsed = parseFloat(amount) || 0;
  const error =
    refundable !== undefined && parsed > refundable
      ? `Your refundable balance is ${fmtMoney(refundable)} ${TOKEN_SYMBOL}`
      : undefined;
  const field = { value: amount, onChange: setAmount, error };

  return (
    <Card className="space-y-4 p-5">
      <NumberInput
        label={`Refund ${TOKEN_SYMBOL}`}
        max={refundable}
        note={refundable !== undefined && `Refundable: ${fmtMoney(refundable)} ${TOKEN_SYMBOL}`}
        {...field}
      />
      <Button size="lg" className="w-full" disabled={parsed <= 0 || !!error} onClick={tx.open}>
        Refund
      </Button>

      <TransactionDialog
        tx={tx}
        title="Refund"
        disabled={parsed <= 0 || !!error}
        steps={[
          {
            label: "Confirm refund",
            noun: "Refund",
            about: `${amount} ${TOKEN_SYMBOL} from ${campaignName}`,
            result: `${amount} ${TOKEN_SYMBOL} is back in your wallet.`,
            send: () => refund(parseUnits(amount || "0", 6)),
            onDone: () => setAmount(""),
          },
        ]}
        notice={
          <Notice title="Only the refundable part can be returned">
            Money already at work comes back as profit, not a refund.
          </Notice>
        }
      >
        <Summary>
          <SummaryRow label="Refundable balance">
            {refundable === undefined ? <Figure zero>—</Figure> : <TokenAmount value={refundable} />}
          </SummaryRow>
        </Summary>
        <NumberInput size="md" label="Amount to refund" suffix={TOKEN_SYMBOL} {...field} />
        <Summary>
          <SummaryRow label="You receive">
            <TokenAmount value={error ? 0 : parsed} />
          </SummaryRow>
        </Summary>
      </TransactionDialog>
    </Card>
  );
}
