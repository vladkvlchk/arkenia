import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";

/** An amount of the token with its unit. A line break never tears the two apart. */
export function TokenAmount({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("whitespace-nowrap", className)}>
      {fmtMoney(value)} {TOKEN_SYMBOL}
    </span>
  );
}
