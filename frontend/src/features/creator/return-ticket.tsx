"use client";

import { useState } from "react";
import { parseUnits } from "viem";
import {
  Button,
  Card,
  inputClasses,
  Notice,
  NumberInput,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Summary,
  SummaryRow,
} from "@/shared/ui";
import { TransactionDialog, useApproval, useTransaction } from "@/entities/transaction";
import type { Campaign } from "@/entities/campaign";
import { useWallet } from "@/shared/lib/mock-wallet";
import { useCampaignActions } from "@/lib/hooks/campaign";
import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

const ALL = "all";

/** What the money at work has brought goes to the people who hold shares. */
export function ReturnTicket({ campaign: { address, name, cohortCount } }: { campaign: Campaign }) {
  const { tokenBalance } = useWallet();
  const { returnFunds, returnFundsToAll } = useCampaignActions(address);
  const approval = useApproval(address);
  const tx = useTransaction();
  const [amount, setAmount] = useState("");
  const [round, setRound] = useState(ALL);

  if (cohortCount === 0) {
    return (
      <Card className="p-5 text-sm text-ink-muted">
        Profit goes to the holders of a round. There is none yet: send money to work first.
      </Card>
    );
  }

  const parsed = parseFloat(amount) || 0;
  const base = parseUnits(amount || "0", 6);
  const balance = tokenBalance !== undefined && `${fmtMoney(tokenBalance)} ${TOKEN_SYMBOL}`;
  const error = tokenBalance !== undefined && parsed > tokenBalance ? `Exceeds your balance of ${balance}` : undefined;
  const field = { value: amount, onChange: setAmount, error };
  const holders = round === ALL ? "all rounds" : `round ${round}`;

  const choice = (className: string) => (
    <Select value={round} onValueChange={setRound}>
      <SelectTrigger aria-label="Round" className={className}>
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={ALL}>All rounds</SelectItem>
        {Array.from({ length: cohortCount }, (_, i) => cohortCount - i).map((index) => (
          <SelectItem key={index} value={String(index)}>
            Round {index}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <Card className="space-y-4 p-5">
      <NumberInput label={`Return ${TOKEN_SYMBOL}`} max={tokenBalance} note={balance && `Balance: ${balance}`} {...field} />
      {choice(cn(inputClasses, "h-12 justify-between tracking-normal"))}
      <Button size="lg" className="w-full" disabled={parsed <= 0 || !!error} onClick={tx.open}>
        Return funds
      </Button>

      <TransactionDialog
        tx={tx}
        title="Return profit"
        disabled={parsed <= 0 || !!error}
        steps={[
          ...approval(base),
          {
            label: "Return profit",
            noun: "Return",
            about: `${amount} ${TOKEN_SYMBOL} to ${holders} of ${name}`,
            result: `${amount} ${TOKEN_SYMBOL} is there for the holders of ${holders} to claim.`,
            send: () => (round === ALL ? returnFundsToAll(base) : returnFunds(base, BigInt(round))),
            onDone: () => setAmount(""),
          },
        ]}
        notice={
          <Notice title="Split between share holders automatically">
            Holders of {holders} get profit in proportion to their shares.
            {round === ALL && cohortCount > 1 && " A share of the newest round gets as much as a share of the first."} Open
            orders for these shares end with it.
          </Notice>
        }
      >
        <Summary>
          <SummaryRow label="Round">{choice("h-auto gap-2 rounded-xs p-0 text-base tracking-normal")}</SummaryRow>
        </Summary>
        <NumberInput size="md" label="Amount" suffix={TOKEN_SYMBOL} {...field} />
        {balance && (
          <Summary>
            <SummaryRow label="Wallet balance">{balance}</SummaryRow>
          </Summary>
        )}
      </TransactionDialog>
    </Card>
  );
}
