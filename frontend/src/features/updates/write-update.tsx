"use client";

import { useId } from "react";
import { Field, Notice, Textarea } from "@/shared/ui";
import { Lock } from "@/shared/ui/icons";
import { fmtNum } from "@/shared/lib/format";
import { useDraft } from "@/shared/lib/use-draft";
import { TransactionDialog, type Transaction } from "@/entities/transaction";
import { usePostUpdate } from "@/lib/hooks/updates";

/** The most that the server takes. */
const MAX = 2000;

interface WriteUpdateProps {
  tx: Transaction;
  campaign: { address: `0x${string}`; name: string };
}

/** The window for an update. It says before the signature what cannot be undone after it. */
export function WriteUpdate({ tx, campaign }: WriteUpdateProps) {
  const id = useId();
  const post = usePostUpdate(campaign.address);
  const [typed, setTyped] = useDraft(`update:${campaign.address}`);
  const text = typed.trim();
  const isTooLong = text.length > MAX;

  return (
    <TransactionDialog
      tx={tx}
      title="New update"
      disabled={!text || isTooLong}
      steps={[
        {
          label: "Sign and post",
          noun: "Update",
          about: campaign.name,
          result: "Everyone can read your update now.",
          signature: true,
          unanswered:
            "Our server did not answer, so your update may be public already. Try again with the same words: they are not posted twice.",
          send: () => post(text),
          onDone: () => setTyped(""),
        },
      ]}
      notice={
        <Notice tone="warning" icon={Lock} title="It stays as you post it">
          Nobody can change or remove an update, you included. To correct one, write another. Posting takes a signature
          and no gas.
        </Notice>
      }
    >
      <Field
        label="Text"
        labelEnd={`${fmtNum(text.length)} / ${fmtNum(MAX)}`}
        error={isTooLong ? "Too long. Make it shorter, or write two updates." : undefined}
        htmlFor={id}
      >
        <Textarea
          id={id}
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="What should your investors know?"
          dir="auto"
          aria-invalid={isTooLong || undefined}
          className="h-52"
        />
      </Field>
    </TransactionDialog>
  );
}
