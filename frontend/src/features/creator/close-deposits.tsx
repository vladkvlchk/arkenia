"use client";

import { useState } from "react";
import { Button, Checkbox, Notice, Summary, SummaryRow } from "@/shared/ui";
import { Lock } from "@/shared/ui/icons";
import { TransactionDialog, useTransaction } from "@/entities/transaction";
import { useCampaignActions } from "@/lib/hooks/campaign";

interface CloseDepositsProps {
  address: `0x${string}`;
  campaignName: string;
  /** They are closed already. */
  closed: boolean;
}

/** The one thing here that can be done only once, and never undone. It says so before, and asks. */
export function CloseDeposits({ address, campaignName, closed }: CloseDepositsProps) {
  const { closePool } = useCampaignActions(address);
  const tx = useTransaction();
  const [understood, setUnderstood] = useState(false);

  return (
    <div className="mt-4">
      {closed ? (
        <p className="text-xs text-ink-subtle">
          Deposits are closed for good. Refunds, sending to work, returns, claims and the premarket keep working.
        </p>
      ) : (
        <>
          <Button
            variant="plain"
            size="lg"
            className="w-full"
            onClick={() => {
              setUnderstood(false);
              tx.open();
            }}
          >
            Close deposits
          </Button>
          <p className="mt-2 text-xs text-ink-subtle">
            Stops new deposits for good. Money already in the pool stays refundable until you send it to work.
          </p>
        </>
      )}

      {/* Outside of the choice above: it still has to say that it is done. */}
      <TransactionDialog
        tx={tx}
        title="Close deposits?"
        disabled={!understood}
        steps={[
          {
            label: "Close deposits",
            noun: "Closing deposits",
            about: campaignName,
            result: "This campaign takes no new deposits any more. Everything else works as before.",
            send: closePool,
          },
        ]}
        notice={
          <>
            <Notice tone="warning" icon={Lock} title="This can't be undone">
              Nobody will be able to deposit into this campaign again, you included.
            </Notice>
            <Checkbox checked={understood} onChange={(e) => setUnderstood(e.target.checked)}>
              I understand that deposits can&apos;t be opened again
            </Checkbox>
          </>
        }
      >
        <Summary>
          <SummaryRow label="Campaign">{campaignName}</SummaryRow>
        </Summary>
        <p className="text-sm text-ink-muted">
          Investors can still take a refund, claim profit and trade shares. You can still send the pool to work and
          return profit.
        </p>
      </TransactionDialog>
    </div>
  );
}
