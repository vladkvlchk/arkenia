import { formatUnits, parseUnits } from "viem";
import { toAmountString } from "@/shared/lib/amount";
import { fmtCount, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderSide } from "@/entities/market";
import type { ApiOrder } from "@/lib/api/client";

/** Display units to base units. Exact for every amount read from the chain: those have six decimals. */
const toBase = (value: number) => parseUnits(toAmountString(value), 6);
const fromBase = (value: bigint) => Number(formatUnits(value, 6));

export interface OrderDraft {
  side: OrderSide;
  /** As they were typed. */
  price: string;
  shares: string;
}

/** What an order has to fit in. */
export interface OrderLimits {
  /** Undefined without a wallet. Nothing is known then about what it could buy or sell. */
  maker?: string;
  /** Shares of the round that the maker holds. Undefined until it is read. */
  held?: number;
  /**
   * Every share the round will ever have, fixed when the money was sent to work. The part that the maker does not
   * hold is the most a bid can ever buy.
   */
  supply: number;
  /** USDC in the wallet. Undefined until it is read. */
  balance?: bigint;
  /** All live orders of the round, those of the maker included. */
  orders: ApiOrder[];
}

/** What would be signed, and what speaks against it. */
export function checkOrder(draft: OrderDraft, { maker, held, supply, balance, orders }: OrderLimits) {
  const { side } = draft;
  const price = parseFloat(draft.price) || 0;
  const shares = parseFloat(draft.shares) || 0;

  // Counted in the base units that get signed. As floats, 100 × 1.15 is 114.99999999999999, and the order would be
  // for less than the price that was typed. And 0.001 × 0.0004 is not zero, while on the chain it is: an order that
  // gives shares away for nothing.
  const priceBase = toBase(price);
  const shareAmount = toBase(shares);
  const usdcAmount = (shareAmount * priceBase) / 1_000_000n;

  // An ask sells what the maker holds. A bid buys from everyone else, so it can never get more than they hold
  // together: a round never grows. A bid must also be paid for when it is filled.
  const own = toBase(held ?? 0);
  const everything = toBase(supply);
  const others = everything > own ? everything - own : 0n;
  const affordable = balance !== undefined && priceBase > 0n ? (balance * 1_000_000n) / priceBase : undefined;
  const buyable = affordable !== undefined && affordable < others ? affordable : others;
  const sellable = held === undefined ? undefined : own;
  const most = side === "ask" ? sellable : buyable;

  let sharesError: string | undefined;
  if (maker && held !== undefined && side === "ask" && shareAmount > own) {
    sharesError = `You hold ${fmtCount(held, "share")} in this round`;
  }
  if (maker && side === "bid" && shareAmount > others) {
    sharesError =
      others > 0n
        ? `Others hold only ${fmtCount(fromBase(others), "share")} in this round`
        : "Nobody else holds shares in this round";
  }

  let totalError: string | undefined;
  if (side === "bid" && balance !== undefined && usdcAmount > balance) {
    totalError =
      balance > 0n ? `You have only ${fmtMoney(fromBase(balance))} ${TOKEN_SYMBOL}` : `You have no ${TOKEN_SYMBOL}`;
  }

  // Orders here never fill each other: a bid at or above an ask only waits next to it. When the ask is the
  // maker's own, anyone can buy from it and sell to the bid, and the maker pays the difference. When it is
  // someone else's, it can be bought right away instead.
  const crossed =
    price > 0
      ? orders
          .filter((o) => (side === "bid" ? o.side === "ask" && o.price <= price : o.side === "bid" && o.price >= price))
          .sort((a, b) => (side === "bid" ? a.price - b.price : b.price - a.price) || a.placedAt.localeCompare(b.placedAt))
      : [];
  const isOwn = (o: ApiOrder) => o.maker.toLowerCase() === maker?.toLowerCase();
  const ownPrice = crossed.find(isOwn)?.price;
  let priceError: string | undefined;
  if (ownPrice !== undefined) {
    const at = fmtPrice(ownPrice);
    priceError =
      side === "bid"
        ? `You already sell at ${at}. Bid lower, or cancel that ask first. Otherwise someone can buy from you at ${at} and sell back to you at this price.`
        : `You already buy at ${at}. Ask higher, or cancel that bid first. Otherwise someone can buy from you at this price and sell back to you at ${at}.`;
  }

  return {
    price,
    shares,
    total: fromBase(usdcAmount),
    shareAmount,
    usdcAmount,
    /** For the button that fills in the most. */
    max: most === undefined ? undefined : fromBase(most),
    priceError,
    sharesError,
    totalError,
    /** The best order of somebody else that can be had right away at this price or a better one. */
    takeable: crossed.find((o) => !isOwn(o)),
    valid: shareAmount > 0n && usdcAmount > 0n && !priceError && !sharesError && !totalError,
  };
}
