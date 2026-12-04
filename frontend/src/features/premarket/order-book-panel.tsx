import { Card, CardHeader, CardTitle, EmptyState } from "@/shared/ui";
import { BookOpen } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { fmtCount, fmtNum } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderBook, OrderLevel } from "@/entities/market";

interface OrderBookPanelProps {
  book?: OrderBook;
  /** Called with the price of the level that was clicked, to use it in the order form. */
  onPickPrice?: (price: number) => void;
}

/**
 * Two-sided per-cohort book. Depth is drawn as quiet background bars —
 * proportional, unanimated, honest.
 */
export function OrderBookPanel({ book, onPickPrice }: OrderBookPanelProps) {
  if (!book || (book.bids.length === 0 && book.asks.length === 0)) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Order book</CardTitle>
        </CardHeader>
        <EmptyState
          icon={BookOpen}
          title="No open orders for this cohort"
          description="Place the first bid or ask — orders rest onchain until filled or cancelled."
        />
      </Card>
    );
  }

  const bestBid = book.bids[0]?.price;
  const bestAsk = book.asks[0]?.price;
  const bothSides = bestBid !== undefined && bestAsk !== undefined;
  // Orders here never fill each other, so a bid can sit at or above an ask. A spread
  // computed from such a pair is zero or negative, and says nothing a person can use.
  const crossed = bothSides && bestBid >= bestAsk;
  const spread =
    bothSides && !crossed ? (((bestAsk - bestBid) / ((bestAsk + bestBid) / 2)) * 100).toFixed(2) : undefined;
  const maxSize = Math.max(...[...book.bids, ...book.asks].map((l) => l.size));

  return (
    <Card>
      <CardHeader>
        <CardTitle>Order book</CardTitle>
        <span className="t-label">Price in {TOKEN_SYMBOL} per share</span>
      </CardHeader>
      <div className="grid grid-cols-2">
        <BookSide side="bid" levels={book.bids} maxSize={maxSize} onPick={onPickPrice} />
        <BookSide
          side="ask"
          levels={book.asks}
          maxSize={maxSize}
          onPick={onPickPrice}
          className="border-l border-line"
        />
      </div>
      <div className="flex items-center justify-center gap-3 border-t border-line px-4 py-2.5 text-[13px] text-ink-muted">
        {bestBid !== undefined && <span className="text-success">{bestBid.toFixed(3)}</span>}
        <span aria-hidden className="text-ink-faint">/</span>
        {bestAsk !== undefined && <span className="text-danger">{bestAsk.toFixed(3)}</span>}
        {spread && <span className="text-ink-subtle">spread {spread}%</span>}
        {crossed && (
          <span className="text-warning">{bestBid > bestAsk ? "bid above ask" : "bid equals ask"}</span>
        )}
      </div>
    </Card>
  );
}

function BookSide({
  side,
  levels,
  maxSize,
  onPick,
  className,
}: {
  side: "bid" | "ask";
  levels: OrderLevel[];
  maxSize: number;
  onPick?: (price: number) => void;
  className?: string;
}) {
  const isBid = side === "bid";
  const Row = onPick ? "button" : "div";
  return (
    <div className={className}>
      <div
        className={cn(
          "t-label flex justify-between px-4 py-2 font-medium",
          !isBid && "flex-row-reverse"
        )}
      >
        <span>Size</span>
        <span>{isBid ? "Bid" : "Ask"}</span>
      </div>
      <ul>
        {levels.map((level) => (
          <li key={level.price}>
            <Row
              {...(onPick && {
                type: "button" as const,
                onClick: () => onPick(level.price),
                "aria-label": `Use the price ${level.price.toFixed(3)}: ${isBid ? "a bid" : "an ask"} for ${fmtCount(level.size, "share")}`,
              })}
              className={cn(
                "relative flex w-full items-center justify-between px-4 py-1.5 text-[13px]",
                !isBid && "flex-row-reverse",
                onPick &&
                  "transition-colors duration-150 hover:bg-ink/[0.04] focus-visible:outline-offset-[-2px]"
              )}
            >
              <span
                aria-hidden
                className={cn(
                  "absolute inset-y-0.5 w-[var(--depth)] rounded-sm",
                  isBid ? "right-0 bg-success-soft" : "left-0 bg-danger-soft"
                )}
                style={{ "--depth": `${(level.size / maxSize) * 100}%` } as React.CSSProperties}
              />
              <span className="relative text-ink-muted">{fmtNum(level.size)}</span>
              <span className={cn("relative font-medium", isBid ? "text-success" : "text-danger")}>
                {level.price.toFixed(3)}
              </span>
            </Row>
          </li>
        ))}
      </ul>
    </div>
  );
}
