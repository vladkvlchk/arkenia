"use client";

import { useState } from "react";
import {
  EmptyState,
  PeriodSelect,
  Section,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Table,
  TableContainer,
  TBody,
  Td,
  TdLink,
  Th,
  THead,
  TokenAmount,
  Tr,
  useMore,
} from "@/shared/ui";
import { fmtDateTime, fmtDateTimeYear, fmtDayMonth, truncateAddress } from "@/shared/lib/format";
import { isWithin, type Period } from "@/shared/lib/period";
import { explorerTxUrl } from "@/shared/config";
import type { ActivityItem } from "@/entities/campaign";
import { ACTIVITY, nameOf, roundOf } from "./activity-type";

interface ActivityTableProps {
  items: ActivityItem[];
  /** How many rows to begin with, and to add with "Show more". */
  step: number;
  /** There are older ones, which were not asked for. */
  atLeast?: boolean;
}

/** The premarket has a page of its own, and is no part of what is told about a campaign. */
const TYPES = Object.entries(ACTIVITY).filter(([type]) => !["buy", "sell", "order"].includes(type));

/** Everything that has happened with the money, newest first. Each row leads to its transaction. */
export function ActivityTable({ items, step, atLeast }: ActivityTableProps) {
  const [period, setPeriod] = useState<Period>("all");
  const [type, setType] = useState("all");
  const matching = items.filter((i) => (type === "all" || i.type === type) && isWithin(i.at, period));
  const { shown, more } = useMore(matching, step, atLeast);

  return (
    <Section
      title="Activity"
      end={
        items.length > 0 && (
          <>
            <PeriodSelect value={period} onValueChange={setPeriod} />
            <Select value={type} onValueChange={setType}>
              <SelectTrigger aria-label="Type">
                <SelectValue />
              </SelectTrigger>
              <SelectContent align="end">
                <SelectItem value="all">All types</SelectItem>
                {TYPES.map(([value, label]) => (
                  <SelectItem key={value} value={value}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </>
        )
      }
    >
      {matching.length === 0 ? (
        <EmptyState
          title={items.length === 0 ? "No activity yet" : "Nothing like that"}
          description={
            items.length === 0
              ? "Deposits, refunds, rounds, returned profit and claims show here, each with a link to its transaction."
              : `${atLeast ? `Not among the latest ${items.length}. ` : ""}Choose another period or type to see more.`
          }
        />
      ) : (
        <TableContainer footer={more}>
          <Table>
            <THead>
              <Tr>
                <Th>Date</Th>
                <Th>Type</Th>
                <Th>Amount</Th>
                <Th className="max-sm:hidden">User</Th>
                <Th aria-label="Transaction" />
              </Tr>
            </THead>
            <TBody>
              {shown.map((item) => (
                <Tr key={item.id}>
                  <Td className="text-ink-muted">
                    <time dateTime={item.at} title={fmtDateTimeYear(item.at)}>
                      <span className="sm:hidden">{fmtDayMonth(item.at)}</span>
                      <span className="max-sm:hidden">{fmtDateTime(item.at)}</span>
                    </time>
                  </Td>
                  <Td>
                    {nameOf(item)}{" "}
                    <span className="text-xs text-ink-subtle max-sm:block sm:text-sm">{roundOf(item)}</span>
                  </Td>
                  <Td>
                    {/* Closing the pool moves no money. */}
                    {item.type === "close" ? <span className="text-ink-faint">—</span> : <TokenAmount value={item.amount} />}
                  </Td>
                  <Td className="text-ink-muted max-sm:hidden" title={item.actor}>
                    <span aria-hidden className="mr-2 inline-block h-[18px] w-[18px] rounded-full bg-surface-2 align-[-4px]" />
                    {truncateAddress(item.actor)}
                  </Td>
                  <TdLink href={item.txHash && explorerTxUrl(item.txHash)} label="View transaction" />
                </Tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      )}
    </Section>
  );
}
