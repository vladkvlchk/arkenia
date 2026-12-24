import { EmptyState } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { fmtCount, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { OrderBook as Book, OrderLevel, OrderSide } from "@/entities/market";

interface OrderBookProps {
  book: Book;
  /** With the price of the level that was pressed, for the order form. */
  onPickPrice: (price: number) => void;
}

/** Levels that a glance can take in. All orders are in the list below. */
const DEPTH = 8;

/** What people offer for the shares of a round, and what they ask for them. The longer the bar, the more shares. */
export function OrderBook({ book, onPickPrice }: OrderBookProps) {
  const bids = book.bids.slice(0, DEPTH);
  const asks = book.asks.slice(0, DEPTH);

  if (bids.length === 0 && asks.length === 0) {
    return (
      <EmptyState
        title="No orders yet"
        description="Place the first one. It waits here until somebody fills it, or until you cancel it."
      />
    );
  }

  const most = Math.max(...[...bids, ...asks].map((l) => l.size));
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="grid grid-cols-2 gap-x-1.5">
        <Side side="bid" levels={bids} most={most} onPick={onPickPrice} />
        <Side side="ask" levels={asks} most={most} onPick={onPickPrice} />
      </div>
      <Spread bid={bids[0]?.price} ask={asks[0]?.price} />
    </div>
  );
}

/**
 * Orders here never fill each other, so a bid can stand at the price of an ask or above it. The difference says
 * nothing a person can use then.
 */
function Spread({ bid, ask }: { bid?: number; ask?: number }) {
  if (bid === undefined || ask === undefined) return <div className="h-3" />;
  return (
    <p className="flex h-[46px] items-center justify-center gap-2 text-xs text-ink-subtle">
      {bid < ask ? (
        <>
          Spread
          <span className="text-sm text-ink">
            {fmtPrice(ask - bid)} {TOKEN_SYMBOL}
          </span>
        </>
      ) : (
        <span className="text-warning">{bid > ask ? "Bid above ask" : "Bid equals ask"}</span>
      )}
    </p>
  );
}

interface SideProps {
  side: OrderSide;
  levels: OrderLevel[];
  most: number;
  onPick: (price: number) => void;
}

function Side({ side, levels, most, onPick }: SideProps) {
  const isBid = side === "bid";
  // Sizes stand at the outer edges and prices in the middle, so one side is the other in a mirror.
  const row = cn("flex items-center", !isBid && "flex-row-reverse");
  const size = cn("w-[62px] shrink-0", isBid ? "pl-5 text-left" : "pr-5 text-right");
  const price = cn("relative flex-1", isBid ? "pr-5 text-right" : "pl-5 text-left");
  return (
    <div>
      {/* The line under the names goes through the gap between the two sides. */}
      <div className={cn(row, "relative h-11 text-meta text-ink-subtle after:absolute after:inset-x-[-3px] after:bottom-0 after:h-px after:bg-line")}>
        <span className={size}>Size</span>
        <span className={price}>{isBid ? "Bid" : "Ask"}</span>
      </div>
      <ul className="pt-0.5">
        {levels.map((level) => (
          <li key={level.price}>
            <button
              type="button"
              onClick={() => onPick(level.price)}
              aria-label={`Use the price ${fmtPrice(level.price)}: ${isBid ? "a bid" : "an ask"} for ${fmtCount(level.size, "share")}`}
              className={cn(row, "group h-9 w-full text-base focus-visible:-outline-offset-2")}
            >
              <span className={cn(size, "text-ink-subtle")}>{fmtMoney(level.size)}</span>
              <span className={cn(price, isBid ? "text-success" : "text-danger")}>
                <span
                  aria-hidden
                  style={{ width: `${(level.size / most) * 100}%` }}
                  className={cn(
                    "absolute -inset-y-1 rounded-sm transition-[filter] duration-150 group-hover:brightness-95 dark:group-hover:brightness-125",
                    isBid ? "right-0 bg-success-soft" : "left-0 bg-danger-soft"
                  )}
                />
                <span className="relative">{fmtPrice(level.price)}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
