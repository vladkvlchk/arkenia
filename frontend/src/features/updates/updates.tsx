"use client";

import { Button, Card, EmptyState, NotLoaded, Section, ShowMore } from "@/shared/ui";
import { fmtDateTimeYear } from "@/shared/lib/format";
import { useTransaction } from "@/entities/transaction";
import type { UpdateDto } from "@/lib/api/client";
import type { useUpdates } from "@/lib/hooks/updates";
import { WriteUpdate } from "./write-update";

interface UpdatesProps {
  campaign: { address: `0x${string}`; name: string };
  updates: ReturnType<typeof useUpdates>;
  /** The viewer is the one who writes them. */
  isCreator: boolean;
}

/** What the creator has told the investors, and for the creator the way to tell them more. */
export function Updates({ campaign, updates, isCreator }: UpdatesProps) {
  const { list } = updates;
  const tx = useTransaction();
  const write = (variant: "plain" | "outline") =>
    isCreator && (
      <Button variant={variant} onClick={tx.open}>
        Write an update
      </Button>
    );

  return (
    <Section title="Updates" end={!!list?.length && write("plain")}>
      {!list ? (
        <NotLoaded isLoading={updates.isLoading} onRetry={updates.refetch} className="h-[280px]" />
      ) : list.length === 0 ? (
        <EmptyState
          title="No updates yet"
          description={
            isCreator
              ? "Tell your investors what their money does. An update is signed by your wallet, and everyone can read it."
              : "When the creator has something to tell the investors, it will be here."
          }
          action={write("outline")}
        />
      ) : (
        <>
          <Card className="border border-line">
            <ol className="divide-y divide-line">
              {list.map((update) => (
                <Update key={update.id} update={update} />
              ))}
            </ol>
          </Card>
          <p className="mt-3 text-xs text-ink-subtle">
            The creator has signed each update. Nobody can change or remove one.
          </p>
          <ShowMore of={updates} />
        </>
      )}
      {/* Outside of the choice above: it still has to say that the first one is posted. */}
      {isCreator && <WriteUpdate tx={tx} campaign={campaign} />}
    </Section>
  );
}

function Update({ update: { createdAt, body } }: { update: UpdateDto }) {
  return (
    <li className="p-5 sm:p-6">
      <time dateTime={createdAt} className="block text-xs text-ink-subtle">
        {fmtDateTimeYear(createdAt)}
      </time>
      <p dir="auto" className="mt-2 whitespace-pre-wrap text-base leading-[24.8px] text-ink [overflow-wrap:anywhere]">
        {body}
      </p>
    </li>
  );
}
