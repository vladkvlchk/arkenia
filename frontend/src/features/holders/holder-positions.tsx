"use client";

import { useState } from "react";
import {
  Figure,
  sortRows,
  SortTh,
  Table,
  TableContainer,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  useMore,
  type Sorting,
} from "@/shared/ui";
import { fmtMoney, sumTokens } from "@/shared/lib/format";
import { HolderCell } from "./holder-cell";
import type { HoldersProps } from "./holders-of";

const STEP = 10;

const COLUMNS = [
  { key: "refundable", label: "Refundable" },
  { key: "shares", label: "Shares" },
  { key: "profit", label: "Profit" },
] as const;

/** What each holder of a campaign has in it, and has made of it. */
export function HolderPositions({ holders, atLeast }: HoldersProps) {
  const [sorting, setSorting] = useState<Sorting<(typeof COLUMNS)[number]["key"]>>({ by: "shares", descending: true });
  const rows = holders.map((h) => ({ ...h, profit: sumTokens([h.claimed, h.claimable]) }));
  const { shown, more } = useMore(sortRows(rows, sorting), STEP, atLeast);

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <Th>Holder</Th>
            {COLUMNS.map(({ key, label }) => (
              <SortTh key={key} column={key} sorting={sorting} onSortingChange={setSorting}>
                {label}
              </SortTh>
            ))}
          </Tr>
        </THead>
        <TBody>
          {shown.map((h) => (
            <Tr key={h.account}>
              <HolderCell account={h.account} tag={h.tag} />
              {COLUMNS.map(({ key }) => (
                <Td key={key}>
                  <Figure zero={h[key] === 0}>{fmtMoney(h[key])}</Figure>
                </Td>
              ))}
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}
