"use client";

import { useEffect, useRef, useState } from "react";
import { formatUnits, maxUint256, parseUnits } from "viem";
import { usePublicClient, useReadContract } from "wagmi";
import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert } from "lucide-react";
import {
  Button,
  Card,
  CardBody,
  CardHeader,
  CardTitle,
  NumberInput,
  Tabs,
  TabsList,
  TabsTrigger,
  TokenAmount,
  useToast,
} from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { toAmountString } from "@/shared/lib/amount";
import { fmtCount, fmtNum } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderSide } from "@/entities/market";
import { api, type ApiOrder, type SignedOrderDto } from "@/lib/api/client";
import { usePremarket, type Order } from "@/lib/hooks/premarket";
import { useCampaignActions, useToken, useTokenActions } from "@/lib/hooks/campaign";
import { campaignContract } from "@/lib/contracts";
import { confirmTransaction } from "@/lib/tx/confirm";
import { failureToast } from "@/lib/tx/failure";

type Addr = `0x${string}`;

const ORDER_TTL_DAYS = 7;

/** Display units to base units. Exact for every amount read from the chain: those have six decimals. */
const toBase = (value: number) => parseUnits(toAmountString(value), 6);
const fromBase = (value: bigint) => Number(formatUnits(value, 6));

interface OrderTicketProps {
  campaign: Addr;
  cohortIndex: number;
  /** Head cohort — a sell order is only fillable once the maker is settled to it. */
  currentCohort: number;
  /** Viewer's shares in this cohort — the sell-side ceiling. */
  yourShares: number;
  /**
   * Every share the cohort will ever have, fixed when the creator withdrew. The part the viewer
   * does not hold is the most a bid can ever buy. Undefined until it is read.
   */
  cohortShares?: number;
  /** The cohort's live orders, the viewer's own included. */
  orders?: ApiOrder[];
  /** A price chosen in the order book. Each choice is a new object, so one price can be chosen twice. */
  pick?: { price: number };
  /** Opens the fill dialog for an order that can be taken right away. */
  onTake?: (order: ApiOrder) => void;
}

/**
 * Rest a signed bid/ask. Signing is gasless; the order lives in the backend book
 * until someone fills it on-chain. Preflights make the order actually fillable:
 * a bid needs a USDC allowance (fills pull the maker's USDC), and either side
 * needs the maker settled to the head cohort (fillOrder reverts MakerNotSettled
 * otherwise, for a bid as much as for an ask).
 */
export function OrderTicket({
  campaign,
  cohortIndex,
  currentCohort,
  yourShares,
  cohortShares,
  orders = [],
  pick,
  onTake,
}: OrderTicketProps) {
  const wallet = useWallet();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const publicClient = usePublicClient();
  const premarket = usePremarket(campaign);
  const { settleTo } = useCampaignActions(campaign);
  const { approve } = useTokenActions();
  const { allowance, balance, isSuccess: balanceRead } = useToken(wallet.address as Addr | undefined, campaign);
  const { data: settledUpTo } = useReadContract({
    ...campaignContract(campaign),
    functionName: "settledUpTo",
    args: [(wallet.address ?? "0x0000000000000000000000000000000000000000") as Addr],
    query: { enabled: wallet.status === "connected" },
  });

  const [side, setSide] = useState<OrderSide>("bid");
  const [price, setPrice] = useState("");
  const [size, setSize] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [step, setStep] = useState<string | null>(null);
  const sharesRef = useRef<HTMLInputElement>(null);

  // A price chosen in the book replaces the typed one, and the size is what comes next.
  useEffect(() => {
    if (!pick) return;
    setPrice(toAmountString(pick.price));
    sharesRef.current?.focus();
  }, [pick]);

  const parsedPrice = parseFloat(price) || 0;
  const parsedSize = parseFloat(size) || 0;
  const total = parsedPrice * parsedSize;
  const connected = wallet.status === "connected";

  // Validate the base units that actually get signed, not the floats behind
  // them. Price and size can each sit inside the token's six decimals while
  // their product falls below it — 0.001 × 0.0004 is 4e-7 USDC, which is zero
  // on chain. A float check would rest an order giving shares away for nothing.
  const shareAmount = parseUnits(toAmountString(parsedSize), 6);
  const usdcAmount = parseUnits(toAmountString(total), 6);

  // An ask sells what the maker holds. A bid buys from everyone else, so it can never get
  // more than they hold together: a cohort never grows. A bid must also be paid for when it
  // is filled. In base units, so that typing the exact limit is never refused by a float.
  const held = toBase(yourShares);
  const cohortSupply = cohortShares !== undefined ? toBase(cohortShares) : undefined;
  const othersHold = cohortSupply === undefined ? undefined : cohortSupply > held ? cohortSupply - held : 0n;
  const priceBase = toBase(parsedPrice);
  const affordable = balanceRead && priceBase > 0n ? (balance * 1_000_000n) / priceBase : undefined;
  const canBuy =
    othersHold === undefined ? undefined : affordable !== undefined && affordable < othersHold ? affordable : othersHold;

  const sizeError =
    side === "ask"
      ? shareAmount > held
        ? `You hold ${fmtCount(yourShares, "share")} in this cohort`
        : undefined
      : othersHold !== undefined && shareAmount > othersHold
        ? othersHold > 0n
          ? `Others hold only ${fmtCount(fromBase(othersHold), "share")} in this cohort`
          : "Nobody else holds shares in this cohort"
        : undefined;

  const usdcError =
    side === "bid" && balanceRead && usdcAmount > balance
      ? balance > 0n
        ? `You have only ${fmtNum(fromBase(balance))} ${TOKEN_SYMBOL}`
        : `You have no ${TOKEN_SYMBOL}`
      : undefined;

  // Orders here never fill each other: a bid at or above an ask only waits next to it. When
  // the ask is the viewer's own, anyone can buy from it and sell to the bid, and the viewer
  // pays the difference. When it is someone else's, it can be bought right away instead.
  const me = wallet.address?.toLowerCase();
  const crossed =
    parsedPrice > 0
      ? orders.filter((o) =>
          side === "bid" ? o.side === "ask" && o.price <= parsedPrice : o.side === "bid" && o.price >= parsedPrice
        )
      : [];
  const bestFirst = (a: ApiOrder, b: ApiOrder) =>
    (side === "bid" ? a.price - b.price : b.price - a.price) || a.placedAt.localeCompare(b.placedAt);
  const ownCrossed = crossed.filter((o) => o.maker.toLowerCase() === me).sort(bestFirst)[0];
  const takeable = crossed.filter((o) => o.maker.toLowerCase() !== me).sort(bestFirst)[0];

  const ownPrice = ownCrossed?.price.toFixed(3);
  const priceError = ownCrossed
    ? side === "bid"
      ? `You already sell at ${ownPrice}. Bid lower, or cancel that ask first. Otherwise someone can buy from you at ${ownPrice} and sell back to you at this price.`
      : `You already buy at ${ownPrice}. Ask higher, or cancel that bid first. Otherwise someone can buy from you at this price and sell back to you at ${ownPrice}.`
    : undefined;

  const valid =
    connected && shareAmount > 0n && usdcAmount > 0n && !sizeError && !usdcError && !priceError;

  async function submit() {
    if (!valid || !wallet.address) return;
    setSubmitting(true);
    try {
      if (side === "bid" && allowance < usdcAmount) {
        // Fills pull the maker's USDC peer-to-peer — approve once, up front.
        setStep(`Approving ${TOKEN_SYMBOL}…`);
        await confirmTransaction(publicClient, await approve(campaign, maxUint256), "Approval");
      }
      if (Number(settledUpTo ?? 0n) < currentCohort) {
        // fillOrder checks this before anything else, on both sides. For an ask it also
        // materialises the shares being sold. A wallet that never deposited needs it too.
        setStep("Settling your account…");
        await confirmTransaction(
          publicClient,
          await settleTo(wallet.address as Addr, BigInt(currentCohort)),
          "Settlement"
        );
      }

      setStep("Waiting for signature…");
      const order: Order = {
        maker: wallet.address as Addr,
        isSell: side === "ask",
        cohortId: BigInt(cohortIndex),
        shareAmount,
        usdcAmount,
        nonce: BigInt(Date.now()),
        deadline: BigInt(Math.floor(Date.now() / 1000) + ORDER_TTL_DAYS * 86_400),
      };
      const signature = await premarket.signOrder(order);

      setStep("Publishing…");
      const dto: SignedOrderDto = {
        maker: order.maker,
        isSell: order.isSell,
        cohortId: order.cohortId.toString(),
        shareAmount: order.shareAmount.toString(),
        usdcAmount: order.usdcAmount.toString(),
        nonce: order.nonce.toString(),
        deadline: order.deadline.toString(),
      };
      await api.submitOrder(campaign, dto, signature as Addr);
      await queryClient.invalidateQueries({ queryKey: ["v3", "orderbook", campaign.toLowerCase()] });

      setPrice("");
      setSize("");
      toast({
        title: side === "bid" ? "Bid resting" : "Ask resting",
        description: `${fmtCount(parsedSize, "share")} of Cohort #${cohortIndex} at ${parsedPrice.toFixed(3)} ${TOKEN_SYMBOL} — signed off-chain, no gas spent.`,
        intent: "success",
      });
    } catch (e) {
      const title = "Order not placed";
      toast(failureToast({ stopped: title, failed: title, unknown: "The order may not be placed" }, e));
    } finally {
      setSubmitting(false);
      setStep(null);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Place order</CardTitle>
        <span className="t-label">Cohort #{cohortIndex}</span>
      </CardHeader>
      <CardBody className="space-y-4">
        <Tabs value={side} onValueChange={(v) => setSide(v as OrderSide)}>
          <TabsList variant="segmented" className="w-full">
            <TabsTrigger value="bid" className="flex-1">
              Buy
            </TabsTrigger>
            <TabsTrigger value="ask" className="flex-1">
              Sell
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <NumberInput
          label="Price per share"
          value={price}
          onChange={setPrice}
          suffix={TOKEN_SYMBOL}
          placeholder="1.000"
          error={priceError}
        />
        <NumberInput
          label="Shares"
          value={size}
          onChange={setSize}
          placeholder="0"
          error={sizeError}
          inputRef={sharesRef}
          balancePrecision="auto"
          {...(side === "ask"
            ? { balance: yourShares, balanceLabel: "You hold" }
            : canBuy !== undefined
              ? { balance: fromBase(canBuy), balanceLabel: "You can buy" }
              : {})}
        />

        <div className="space-y-1.5 border-t border-line pt-3">
          <div className="flex items-baseline justify-between text-[13px]">
            <span className="text-ink-muted">{side === "bid" ? "You pay up to" : "You receive up to"}</span>
            <TokenAmount value={total} className={cn("text-ink", usdcError && "text-danger")} />
          </div>
          {usdcError && (
            <p role="alert" className="text-xs text-danger">
              {usdcError}
            </p>
          )}
        </div>

        {takeable && (
          <div
            role="status"
            className="space-y-3 rounded-md border border-warning/25 bg-warning-soft px-4 py-3 text-[13px] leading-5 text-warning"
          >
            <div className="flex items-start gap-2.5">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>
                <span className="font-medium">
                  Someone already {side === "bid" ? "sells" : "buys"} {fmtCount(takeable.remaining, "share")} at{" "}
                  {takeable.price.toFixed(3)}.
                </span>{" "}
                {side === "bid"
                  ? "Buy them now. A bid does not buy them by itself, it only waits."
                  : "Sell to them now. An ask does not sell to them by itself, it only waits."}
              </p>
            </div>
            {onTake && (
              <Button variant="secondary" size="sm" className="w-full" onClick={() => onTake(takeable)}>
                {side === "bid" ? "Buy" : "Sell"} at {takeable.price.toFixed(3)} {TOKEN_SYMBOL}
              </Button>
            )}
          </div>
        )}

        <Button className="w-full" disabled={!valid} loading={submitting} onClick={submit}>
          {step ?? (side === "bid" ? "Sign bid" : "Sign ask")}
        </Button>
        <p className="text-xs leading-5 text-ink-subtle">
          Orders are signed EIP-712 intents — free to place and cancel-safe until filled
          on-chain. Expires in {ORDER_TTL_DAYS} days.
        </p>
      </CardBody>
    </Card>
  );
}
