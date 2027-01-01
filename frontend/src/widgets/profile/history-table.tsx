"use client";

import { useState } from "react";
import Link from "next/link";
import {
  sortRows,
  SortTh,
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
  type Sorting,
} from "@/shared/ui";
import type { Campaign } from "@/entities/campaign";
import { nameOf, roundOf } from "@/features/activity/activity-type";
import { cn } from "@/shared/lib/cn";
import { fmtDateTime, fmtDateTimeYear, fmtDayMonth } from "@/shared/lib/format";
import { explorerTxUrl } from "@/shared/config";
import type { ApiActivityItem } from "@/lib/api/client";

const STEP = 10;

interface HistoryTableProps {
  items: ApiActivityItem[];
  /** Where each of them happened. */
  campaignOf: (address: string) => Pick<Campaign, "address" | "name">;
  /** There are older ones, which were not asked for. */
  atLeast: boolean;
}

/** Everything an account has done, in all campaigns, newest first. Each row leads to where it can be seen. */
export function HistoryTable({ items, campaignOf, atLeast }: HistoryTableProps) {
  const [sorting, setSorting] = useState<Sorting<"at" | "type" | "campaign" | "amount">>({ by: "at", descending: true });
  const rows = items.map((item) => ({
    ...item,
    type: nameOf(item),
    round: roundOf(item),
    campaign: campaignOf(item.campaignAddress).name,
    // Closing the pool moves no money.
    amount: item.type === "close" ? 0 : item.amount,
  }));
  const { shown, more } = useMore(sortRows(rows, sorting), STEP, atLeast);
  const sort = { sorting, onSortingChange: setSorting };

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <SortTh column="at" {...sort} className="lg:w-[215px]">
              Date
            </SortTh>
            <SortTh column="type" text {...sort} className="lg:w-[196px]">
              Type
            </SortTh>
            <SortTh column="campaign" text {...sort} className="max-sm:hidden lg:w-[470px]">
              Campaign
            </SortTh>
            <SortTh column="amount" {...sort}>
              Amount
            </SortTh>
            <Th aria-label="Link" />
          </Tr>
        </THead>
        <TBody>
          {shown.map((row) => (
            <Tr key={row.id}>
              <Td className="text-ink-subtle">
                <time dateTime={row.at} title={fmtDateTimeYear(row.at)}>
                  <span className="sm:hidden">{fmtDayMonth(row.at)}</span>
                  <span className="max-sm:hidden">{fmtDateTime(row.at)}</span>
                </time>
              </Td>
              <Td>
                {row.type} <span className="text-sm text-ink-subtle max-sm:hidden">{row.round}</span>
                <CampaignLink row={row} className="block max-w-[130px] text-xs text-ink-subtle sm:hidden" />
              </Td>
              <Td className="max-sm:hidden">
                <CampaignLink row={row} className="inline-block max-w-[180px] align-bottom lg:max-w-[414px]" />
              </Td>
              <Td>{row.amount === 0 ? <span className="text-ink-faint">—</span> : <TokenAmount value={row.amount} />}</Td>
              {row.txHash ? (
                <TdLink href={explorerTxUrl(row.txHash)} label="View transaction" />
              ) : (
                <TdLink href={`/campaign/${row.campaignAddress}/premarket`} label={`View the premarket of ${row.campaign}`} />
              )}
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

interface CampaignLinkProps {
  row: { campaignAddress: string; campaign: string };
  className: string;
}

function CampaignLink({ row, className }: CampaignLinkProps) {
  return (
    <Link
      href={`/campaign/${row.campaignAddress}`}
      title={row.campaign}
      className={cn("truncate transition-colors duration-150 hover:text-ink-subtle", className)}
    >
      {row.campaign}
    </Link>
  );
}
