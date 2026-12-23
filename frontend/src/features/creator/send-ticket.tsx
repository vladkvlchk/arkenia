"use client";

import { useState } from "react";
import { parseUnits } from "viem";
import { Button, Card, Checkbox, Notice, NumberInput, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { Lock } from "@/shared/ui/icons";
import { TransactionDialog, useTransaction } from "@/entities/transaction";
import type { Campaign } from "@/entities/campaign";
import { useCampaignActions } from "@/lib/hooks/campaign";
import { fmtMoney } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

/** Money leaves the pool for the creator's wallet, and investors get shares of a new round for it. */
export function SendTicket({ campaign }: { campaign: Campaign }) {
  const { address, name, poolBalance, cohortCount } = campaign;
  const { withdraw } = useCampaignActions(address);
  const tx = useTransaction();
  const [amount, setAmount] = useState("");
  const [understood, setUnderstood] = useState(false);

  const round = cohortCount + 1;
  const parsed = parseFloat(amount) || 0;
  const available = `${fmtMoney(poolBalance)} ${TOKEN_SYMBOL}`;
  const error = parsed > poolBalance ? `The pool holds ${available}` : undefined;
  const field = { value: amount, onChange: setAmount, error };

  return (
    <Card className="space-y-4 p-5">
      <NumberInput
        label={`Send ${TOKEN_SYMBOL} to work`}
        max={poolBalance}
        note={`Available in pool: ${available}`}
        {...field}
      />
      <Button
        size="lg"
        className="w-full"
        disabled={parsed <= 0 || !!error}
        onClick={() => {
          setUnderstood(false);
          tx.open();
        }}
      >
        Send to work
      </Button>

      <TransactionDialog
        tx={tx}
        title="Send to work"
        disabled={parsed <= 0 || !!error || !understood}
        steps={[
          {
            label: "Send to work",
            noun: "Sending to work",
            about: `${amount} ${TOKEN_SYMBOL} from ${name}`,
            result: `${amount} ${TOKEN_SYMBOL} is in your wallet, and investors have shares of round ${round}.`,
            send: () => withdraw(parseUnits(amount || "0", 6)),
            onDone: () => setAmount(""),
          },
        ]}
        notice={
          <>
            <Notice tone="warning" icon={Lock} title="This can't be undone">
              Investors can no longer refund this money. They get shares of round {round} instead.
            </Notice>
            <Checkbox checked={understood} onChange={(e) => setUnderstood(e.target.checked)}>
              I understand that this money can&apos;t be refunded
            </Checkbox>
          </>
        }
      >
        <Summary>
          <SummaryRow label="Available in pool">
            <TokenAmount value={poolBalance} />
          </SummaryRow>
        </Summary>
        <NumberInput size="md" label="Amount" suffix={TOKEN_SYMBOL} {...field} />
        <Summary>
          <SummaryRow label="Creates">Round {round}</SummaryRow>
        </Summary>
      </TransactionDialog>
    </Card>
  );
}
