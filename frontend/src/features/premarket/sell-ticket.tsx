"use client";

import { useState } from "react";
import { Card, Field, inputClasses, Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/shared/ui";
import type { Cohort } from "@/entities/campaign";
import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { useWallet } from "@/shared/lib/mock-wallet";
import { OrderTicket } from "./order-ticket";
import { useLiveOrders } from "./use-live-orders";
import { useTakeOrder } from "./take-order";

interface SellTicketProps {
  campaign: `0x${string}`;
  rounds: Cohort[];
}

/** The sale of shares, right on the page of the campaign: an ask on the premarket of one of its rounds. */
export function SellTicket({ campaign, rounds }: SellTicketProps) {
  const connected = useWallet().status !== "disconnected";
  const held = rounds.filter((r) => r.yourShares > 0).reverse();
  const [chosen, setChosen] = useState<number>();
  const round = held.find((r) => r.index === chosen) ?? held[0];

  const { orders, onTaken } = useLiveOrders(campaign, round?.index ?? 0);
  const { take, dialog } = useTakeOrder({ campaign, yourShares: round?.yourShares ?? 0, onTaken });

  return (
    <>
      {round ? (
        <OrderTicket
          campaign={campaign}
          side="ask"
          round={round.index}
          currentRound={rounds.length}
          yourShares={round.yourShares}
          roundShares={round.totalShares}
          orders={orders}
          onTake={take}
        >
          <Field label="Shares of" className="[&_label]:text-base">
            <Select value={String(round.index)} onValueChange={(v) => setChosen(Number(v))}>
              <SelectTrigger aria-label="Shares of" className={cn(inputClasses, "h-12 justify-between tracking-normal")}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {held.map((r) => (
                  <SelectItem key={r.index} value={String(r.index)}>
                    Round {r.index}, {fmtMoney(r.yourShares)} {r.yourShares === 1 ? "share" : "shares"}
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
