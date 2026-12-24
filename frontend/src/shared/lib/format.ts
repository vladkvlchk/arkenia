/**
 * Pure display formatters for the presentational layer.
 * Mirrors the house style from src/lib/fmt.ts (space-separated thousands,
 * no trailing ".00") without a viem dependency, so UI components stay
 * mock-friendly. On-chain bigint amounts go through lib/fmt.ts#fmtToken.
 */

/** 1234567.8 → "1 234 567.8" (non-breaking spaces). */
export function fmtNum(value: number, decimals?: number): string {
  // A wallet read mid-reconnect yields NaN; toFixed would render "NaN.undefined".
  if (!Number.isFinite(value)) return decimals !== undefined ? (0).toFixed(decimals) : "0";
  const str = decimals !== undefined ? value.toFixed(decimals) : value.toString();
  const [intPart, decPart] = str.split(".");
  const spacedInt = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ");
  if (!decPart || /^0+$/.test(decPart)) return spacedInt;
  return `${spacedInt}.${decPart}`;
}

/**
 * Adds token amounts at the token's own precision.
 *
 * Amounts reach the UI as display-unit floats via `formatUnits(x, 6)`, so every true value is a
 * whole number of micro-units — but their float sum is not. `1000 + 319.999999` evaluates to
 * `1319.9999990000001`, and `fmtNum` with no `decimals` renders a float verbatim, which put
 * thirteen digits of IEEE noise in a headline claimable balance. Scaling to integers first
 * removes the error and nothing else: no real amount has more than six decimals.
 *
 * If one part of the sum is unknown, so is the sum.
 */
export function sumTokens(values: number[]): number;
export function sumTokens(values: (number | undefined)[]): number | undefined;
export function sumTokens(values: (number | undefined)[]): number | undefined {
  let micro = 0;
  for (const v of values) {
    if (v === undefined) return undefined;
    micro += Math.round(v * 1e6);
  }
  return micro / 1e6;
}

/** Money-style: always two decimals — "1 250.00". */
export function fmtAmount(value: number): string {
  if (!Number.isFinite(value)) return "0.00";
  const str = value.toFixed(2);
  const [intPart, decPart] = str.split(".");
  return `${intPart.replace(/\B(?=(\d{3})+(?!\d))/g, " ")}.${decPart}`;
}

/**
 * An amount in a sentence, a table or a headline: "1 250", "33.33", "<0.01".
 *
 * Whole amounts go without a fraction. The rest is cut to the cent, not rounded: a balance shown as
 * 100.00 when it is 99.999 is money that cannot be moved.
 */
export function fmtMoney(value: number): string {
  if (!Number.isFinite(value) || Number.isInteger(value)) return fmtNum(value);
  if (value > 0 && value < 0.01) return "<0.01";
  return fmtAmount(Math.trunc(Math.round(value * 1e6) / 1e4) / 100);
}

/** What one share costs: "1.05", "1.0375". Two decimals, and up to four where they say something. */
export function fmtPrice(value: number): string {
  return value.toFixed(4).replace(/0{1,2}$/, "");
}

/** 1, "round" → "1 round", and 3 → "3 rounds" */
export function fmtCount(n: number, noun: string): string {
  return `${fmtNum(n)} ${noun}${n === 1 ? "" : "s"}`;
}

/** 0x1234…abcd */
export function truncateAddress(address?: string | null, chars = 4): string {
  if (!address) return "";
  if (address.length <= 2 + chars * 2) return address;
  return `${address.slice(0, 2 + chars)}…${address.slice(-chars)}`;
}

/** Shown wherever a timestamp is genuinely unknown rather than merely late. */
const NO_DATE = "—";

/**
 * Rounds built from chain reads alone carry no formation timestamp — the
 * indexer supplies it — so an empty string reaches these formatters as a normal
 * case. Date rendering of an unparseable value produces the literal string
 * "Invalid Date", which is worse than admitting the value is missing.
 */
function parseIso(iso: string): Date | null {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** ISO date → "12 Mar 2026" */
export function fmtDate(iso: string): string {
  const date = parseIso(iso);
  if (!date) return NO_DATE;
  return date.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** ISO date → "12 Mar", where there is little room */
export function fmtDayMonth(iso: string): string {
  return parseIso(iso)?.toLocaleDateString("en-GB", { day: "numeric", month: "short" }) ?? NO_DATE;
}

/** ISO date → "12 Mar, 14:03" */
export function fmtDateTime(iso: string): string {
  const date = parseIso(iso);
  return date ? `${fmtDayMonth(iso)}, ${fmtTime(date)}` : NO_DATE;
}

/** ISO date → "12 Mar 2026, 14:03", for records that are read long after. */
export function fmtDateTimeYear(iso: string): string {
  const date = parseIso(iso);
  return date ? `${fmtDate(iso)}, ${fmtTime(date)}` : NO_DATE;
}

/** ISO date → "2h ago", and "12 Mar" once it is a week ago. */
export function fmtAgo(iso: string, now: number): string {
  const date = parseIso(iso);
  if (!date) return NO_DATE;
  const minutes = Math.floor((now - date.getTime()) / 60_000);
  // Less than that is the clock of this device being a little late.
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.getFullYear() === new Date(now).getFullYear() ? fmtDayMonth(iso) : fmtDate(iso);
}

function fmtTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
