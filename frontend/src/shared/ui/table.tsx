"use client";

import { useState } from "react";
import { cn } from "@/shared/lib/cn";
import { ArrowUpRight, ChevronDown, ChevronUp, ChevronUpDown } from "./icons";

interface TableContainerProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Stands under the rows and does not scroll with them. */
  footer?: React.ReactNode;
}

/**
 * The card around a table. A table that is wider than the page scrolls inside of it. On a phone the less
 * important columns can be left out with `max-sm:hidden`, so that a button at the end of a row stays in sight.
 */
export function TableContainer({ className, footer, children, ...props }: TableContainerProps) {
  return (
    <div className={cn("overflow-hidden rounded-xl border border-line bg-surface", className)} {...props}>
      <div className="overflow-x-auto">{children}</div>
      {footer}
    </div>
  );
}

export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full border-collapse text-left", className)} {...props} />;
}

export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={className} {...props} />;
}

export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={className} {...props} />;
}

export function Tr({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return <tr className={cn("border-t border-line first:border-0 [tbody_&]:first:border-t", className)} {...props} />;
}

const CELL = "whitespace-nowrap pr-4 first:pl-4 sm:pr-5 sm:first:pl-5";

export function Th({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return <th scope="col" className={cn(CELL, "h-11 text-meta font-normal text-ink-subtle", className)} {...props} />;
}

export function Td({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn(CELL, "h-14 text-sm text-ink sm:text-base", className)} {...props} />;
}

export interface Sorting<Key extends string> {
  by: Key;
  descending: boolean;
}

interface SortThProps<Key extends string> extends React.ThHTMLAttributes<HTMLTableCellElement> {
  column: Key;
  sorting: Sorting<Key>;
  onSortingChange: (sorting: Sorting<Key>) => void;
  /** Words begin with A. Amounts and dates begin with the largest. */
  text?: boolean;
}

/** The head of a column that sorts the table. A second click turns the order round. */
export function SortTh<Key extends string>({
  column,
  sorting,
  onSortingChange,
  text = false,
  children,
  ...props
}: SortThProps<Key>) {
  const active = sorting.by === column;
  const Arrow = !active ? ChevronUpDown : sorting.descending ? ChevronDown : ChevronUp;
  return (
    <Th aria-sort={active ? (sorting.descending ? "descending" : "ascending") : undefined} {...props}>
      <button
        type="button"
        onClick={() => onSortingChange({ by: column, descending: active ? !sorting.descending : !text })}
        className={cn("inline-flex items-center gap-1 transition-colors duration-150 hover:text-ink", active && "text-ink")}
      >
        {children}
        <Arrow className={cn(!active && "max-sm:hidden")} />
      </button>
    </Th>
  );
}

/** Rows in the order of a column. Equal ones keep the order they came in. */
export function sortRows<Row, Key extends keyof Row & string>(rows: Row[], { by, descending }: Sorting<Key>): Row[] {
  const sign = descending ? -1 : 1;
  return [...rows].sort((a, b) => (a[by] === b[by] ? 0 : a[by] > b[by] ? sign : -sign));
}

/** An amount in a column. Nothing at all is quieter than something. */
export function Figure({ children, zero }: { children: React.ReactNode; zero: boolean }) {
  return zero ? <span className="text-ink-faint">{children}</span> : <>{children}</>;
}

/** The last cell of a row: where on the chain it can be checked. */
export function TdLink({ href, label }: { href?: string; label: string }) {
  return (
    <Td className="w-0 text-right">
      {href && (
        <a
          href={href}
          target="_blank"
          rel="noreferrer"
          aria-label={label}
          className="-mr-2 inline-flex rounded-sm p-2 text-ink-muted transition-colors duration-150 hover:text-ink"
        >
          <ArrowUpRight className="h-3.5 w-3.5" />
        </a>
      )}
    </Td>
  );
}

interface MoreRowsProps {
  shown: number;
  total: number;
  /** The total is not all there is. */
  atLeast?: boolean;
  onMore: () => void;
}

/** The line under a table that adds the next rows. There is none once everything is shown. */
export function MoreRows({ shown, total, atLeast, onMore }: MoreRowsProps) {
  const isEnd = shown >= total;
  if (isEnd && !atLeast) return null;
  return (
    <div className="flex h-11 items-center gap-3 border-t border-line px-4 sm:px-5">
      {!isEnd && (
        <button
          type="button"
          onClick={onMore}
          className="inline-flex items-center gap-1.5 text-sm tracking-[-0.01em] text-ink transition-colors duration-150 hover:text-ink-subtle"
        >
          <ChevronDown />
          Show more
        </button>
      )}
      <span className="text-xs text-ink-subtle">
        {isEnd ? "Older ones are not shown." : `Showing ${shown} of ${total}${atLeast ? "+" : ""}`}
      </span>
    </div>
  );
}

/** The first rows of a table, and the line under them. */
export function useMore<Row>(rows: Row[], step: number, atLeast?: boolean) {
  const [count, setCount] = useState(step);
  return {
    shown: rows.slice(0, count),
    more: <MoreRows shown={count} total={rows.length} atLeast={atLeast} onMore={() => setCount(count + step)} />,
  };
}
