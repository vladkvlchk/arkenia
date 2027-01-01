"use client";

import { useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { formatUnits } from "viem";
import { Button, Card, Notice, NumberInput, Summary, SummaryRow, TokenAmount } from "@/shared/ui";
import { TransactionDialog, useApproval, useTransaction, type Step } from "@/entities/transaction";
import type { Cohort, LiveCohort } from "@/entities/campaign";
import type { OrderSide } from "@/entities/market";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { toAmountString } from "@/shared/lib/amount";
import { fmtCount, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import { api, type ApiOrder } from "@/lib/api/client";
import { usePremarket, type Order } from "@/lib/hooks/premarket";
import { useCampaignActions, useNeedsSettling, useToken } from "@/lib/hooks/campaign";
import { checkOrder } from "./check-order";
import { ShareNotice } from "./share-notice";

type Addr = `0x${string}`;

/**
 * Short on purpose. An order is an offer at the price of today, and the creator can change what a share is worth at any
 * moment. The longer it waits, the more likely somebody fills it because they know something that its maker does not.
 */
const ORDER_TTL_HOURS = 24;
const ENDS = `in ${ORDER_TTL_HOURS} hours, or with the next payout to this round`;
/** `accRay` is what a share was paid in USDC, times 10^27. */
const RAY_DECIMALS = 27;

export interface OrderTicketProps {
  campaign: Addr;
  side: OrderSide;
  /** The one that the order is for, out of all rounds of the campaign. */
  round: LiveCohort;
  rounds: Cohort[];
  /** The live orders of the round, the viewer's own included. */
  orders: ApiOrder[];
  /** A price chosen in the order book. Each choice is a new object, so one price can be chosen twice. */
  pick?: { price: number };
  /** Opens the window for an order that can be taken right away. */
  onTake: (order: ApiOrder) => void;
  /** Above the fields. */
  children?: React.ReactNode;
}

/**
 * Rests a signed bid or ask. Signing is free: the order lives in the backend's book until someone fills it on the
 * chain. The steps before the signature make it one that can be filled. A bid needs an allowance, because a fill
 * pulls the maker's USDC. And on either side the contract refuses a maker whose shares are not written up to the
 * round of the order.
 */
export function OrderTicket(props: OrderTicketProps) {
  const { campaign, side, rounds, orders, pick, onTake, children } = props;
  const { index: round, yourShares, totalShares, accRay } = props.round;
  const wallet = useWallet();
  const queryClient = useQueryClient();
  const premarket = usePremarket(campaign);
  const { settleTo } = useCampaignActions(campaign);
  const approval = useApproval(campaign);
  const { balance } = useToken(wallet.address, campaign);
  const needsSettling = useNeedsSettling(campaign, wallet.address, round, rounds);
  const tx = useTransaction();

  const [price, setPrice] = useState("");
  const [shares, setShares] = useState("");
  const sharesRef = useRef<HTMLInputElement>(null);
  /** What a share had been paid when the price was set. The order is signed for that, because the price was meant for it. */
  const [pricedAt, setPricedAt] = useState({ round, accRay });
  // What was typed stays when another round is chosen, and is for that one from then on.
  if (pricedAt.round !== round) setPricedAt({ round, accRay });

  function changePrice(next: string) {
    setPrice(next);
    setPricedAt({ round, accRay });
  }

  // A price chosen in the book replaces the typed one, and the size is what comes next.
  useEffect(() => {
    if (!pick) return;
    changePrice(toAmountString(pick.price));
    sharesRef.current?.focus();
  }, [pick]);

  // A payout takes money out of what a share is worth. Nobody should sign the old price without having heard of it.
  const paidSince = price === "" ? 0n : accRay - pricedAt.accRay;
  const isOutdated = paidSince > 0n;
  const justPaid = isOutdated && (
    <div role="status">
      <Notice tone="warning" title="The creator has just paid this round">
        Each share got {fmtMoney(Number(formatUnits(paidSince, RAY_DECIMALS)))} {TOKEN_SYMBOL} since you set your price,
        and is worth less by that now.
        <Button variant="outline" className="mt-3 w-full" onClick={() => changePrice(price)}>
          Keep {price} {TOKEN_SYMBOL}
        </Button>
      </Notice>
    </div>
  );

  const buying = side === "bid";
  const order = checkOrder(
    { side, price, shares },
    { maker: wallet.address, held: yourShares, supply: totalShares, balance, orders }
  );
  const { takeable } = order;
  const summary = `${fmtCount(order.shares, "share")} of round ${round} at ${fmtPrice(order.price)} ${TOKEN_SYMBOL}`;

  async function place() {
    const signed: Order = {
      maker: wallet.address as Addr,
      isSell: !buying,
      cohortId: BigInt(round),
      shareAmount: order.shareAmount,
      usdcAmount: order.usdcAmount,
      nonce: BigInt(Date.now()),
      deadline: BigInt(Math.floor(Date.now() / 1000) + ORDER_TTL_HOURS * 3_600),
      accRay: pricedAt.accRay,
    };
    const signature = await premarket.signOrder(signed);
    try {
      await api.submitOrder(
        campaign,
        {
          maker: signed.maker,
          isSell: signed.isSell,
          cohortId: signed.cohortId.toString(),
          shareAmount: signed.shareAmount.toString(),
          usdcAmount: signed.usdcAmount.toString(),
          nonce: signed.nonce.toString(),
          deadline: signed.deadline.toString(),
          accRay: signed.accRay.toString(),
        },
        signature
      );
    } finally {
      // There is one more order in the book, and the next approval has to cover it. Or the server has refused it for
      // something that this page has not seen yet.
      void queryClient.invalidateQueries();
    }
  }

  const steps: Step[] = [
    ...(buying ? approval(order.usdcAmount) : []),
    ...(needsSettling
      ? [
          {
            label: "Update your position",
            noun: "Position update",
            // All the way, so that an order for a newer round does not need another one.
            send: () => settleTo(wallet.address as Addr, BigInt(rounds.length)),
          },
        ]
      : []),
    {
      label: "Sign order",
      noun: "Order",
      about: `${buying ? "Bid" : "Ask"} for ${summary}`,
      result: `Your ${buying ? "bid" : "ask"} for ${summary} is in the order book. It ends ${ENDS}.`,
      signature: true,
      send: place,
      onDone: () => {
        changePrice("");
        setShares("");
      },
    },
  ];

  return (
    <Card className="space-y-4 p-5">
      {children}
      <NumberInput
        label="Price per share"
        value={price}
        onChange={changePrice}
        suffix={TOKEN_SYMBOL}
        error={order.priceError}
      />
      <NumberInput
        label="Shares"
        value={shares}
        onChange={setShares}
        placeholder="0"
        max={wallet.address && order.max}
        error={order.sharesError}
        inputRef={sharesRef}
      />

      <div>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm text-ink-subtle">{buying ? "You pay up to" : "You receive up to"}</span>
          <TokenAmount value={order.total} className={cn("text-ink", order.totalError && "text-danger")} />
        </div>
        {order.totalError && (
          <p role="alert" className="mt-1 text-xs text-danger">
            {order.totalError}
          </p>
        )}
      </div>

      {justPaid}

      {takeable && (
        <div role="status">
          <Notice
            title={`Someone already ${buying ? "sells" : "buys"} ${fmtCount(takeable.remaining, "share")} at ${fmtPrice(takeable.price)}`}
          >
            {buying
              ? "Buy them now. A bid does not buy them by itself, it only waits."
              : "Sell to them now. An ask does not sell to them by itself, it only waits."}
            <Button variant="outline" className="mt-3 w-full" onClick={() => onTake(takeable)}>
              {buying ? "Buy" : "Sell"} at {fmtPrice(takeable.price)} {TOKEN_SYMBOL}
            </Button>
          </Notice>
        </div>
      )}

      <div>
        <Button size="lg" className="w-full" disabled={!order.valid || isOutdated} onClick={tx.open}>
          Sign order
        </Button>
        <p className="mt-4 text-xs text-ink-subtle">
          Signing is free. {buying ? TOKEN_SYMBOL : "Shares"} {buying ? "moves" : "move"} only when someone fills the
          order, and you can cancel it before that.
        </p>
      </div>

      <TransactionDialog
        tx={tx}
        title={buying ? "Buy shares" : "Sell shares"}
        disabled={!order.valid || isOutdated || needsSettling === undefined}
        steps={steps}
        notice={
          <>
            {justPaid || <ShareNotice side={side} />}
            <Notice title={steps.length + tx.done.length > 1 ? "The signature itself is free" : "Signature only, no gas"}>
              Your {buying ? `${TOKEN_SYMBOL} stays` : "shares stay"} yours until the order fills. It ends {ENDS}.
            </Notice>
          </>
        }
      >
        <Summary>
          <SummaryRow label="Round">Round {round}</SummaryRow>
          <SummaryRow label="Shares">{fmtMoney(order.shares)}</SummaryRow>
          <SummaryRow label="Price per share">
            {fmtPrice(order.price)} {TOKEN_SYMBOL}
          </SummaryRow>
        </Summary>
        <Summary className="border-t border-line pt-5">
          <SummaryRow label={buying ? "You pay" : "You receive"} large>
            <TokenAmount value={order.total} />
          </SummaryRow>
        </Summary>
      </TransactionDialog>
    </Card>
  );
}
