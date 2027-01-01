"use client";

import { Card, Field, inputClasses, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui";
import type { LiveCohort } from "@/entities/campaign";
import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { OrderTicket } from "./order-ticket";
import { useLiveOrders } from "./use-live-orders";
import { useRound } from "./use-round";
import { useTakeOrder } from "./take-order";

interface SellTicketProps {
  campaign: `0x${string}`;
  rounds: LiveCohort[];
}

/** The sale of shares, right on the page of the campaign: an ask on the premarket of one of its rounds. */
export function SellTicket({ campaign, rounds }: SellTicketProps) {
  const connected = useWallet().status !== "disconnected";
  const held = rounds.filter((r) => r.yourShares).reverse();
  const [chosen, choose] = useRound(held[0]?.index);
  // The chosen one stays when its last share is sold: what is typed was meant for it, and not for the next in line.
  const options = held.length > 0 ? rounds.filter((r) => held.includes(r) || r.index === chosen).reverse() : [];
  const round = options.find((r) => r.index === chosen);

  const { market, onTaken } = useLiveOrders(campaign, round?.index ?? 0);
  const { take, dialog } = useTakeOrder({ campaign, yourShares: round?.yourShares, onTaken });

  return (
    <>
      {round ? (
        <OrderTicket
          campaign={campaign}
          side="ask"
          round={round}
          rounds={rounds}
          orders={market?.orders ?? []}
          onTake={take}
        >
          <Field label="Shares of" className="[&_label]:text-base">
            <Select value={String(round.index)} onValueChange={(v) => choose(Number(v))}>
              <SelectTrigger aria-label="Shares of" className={cn(inputClasses, "h-12 justify-between tracking-normal")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {options.map(({ index, yourShares = 0 }) => (
                  <SelectItem key={index} value={String(index)}>
                    Round {index}, {fmtMoney(yourShares)} {yourShares === 1 ? "share" : "shares"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </Field>
        </OrderTicket>
      ) : (
        <Card className="p-5">
          <h2 className="font-sans text-base text-ink">{connected ? "No shares to sell" : "Sell your shares"}</h2>
          <p className="mt-1 text-sm text-ink-subtle">
            A deposit turns into shares when the creator sends it to work. Then you can sell them here.
          </p>
        </Card>
      )}
      {dialog}
    </>
  );
}
