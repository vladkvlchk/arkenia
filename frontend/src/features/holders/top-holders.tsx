"use client";

import { Table, TableContainer, TBody, Td, Th, THead, TokenAmount, Tr, useMore } from "@/shared/ui";
import { fmtMoney, sumTokens } from "@/shared/lib/format";
import { HolderCell } from "./holder-cell";
import type { HoldersProps } from "./holders-of";

const STEP = 10;

/** Who has the most money in a campaign, and what part of all of it that is. */
export function TopHolders({ holders, atLeast }: HoldersProps) {
  const { shown, more } = useMore(holders, STEP, atLeast);
  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <Th className="w-0">
              <span className="sr-only">Place</span>
            </Th>
            <Th>Holder</Th>
            <Th>Invested</Th>
            <Th className="sm:w-[260px]">Part of total</Th>
          </Tr>
        </THead>
        <TBody>
          {shown.map(({ account, tag, refundable, shares, part }, i) => (
            <Tr key={account}>
              <Td className="text-ink-subtle">{i + 1}</Td>
              <HolderCell account={account} tag={tag} />
              <Td>
                <TokenAmount value={sumTokens([refundable, shares])} />
              </Td>
              <Td>
                <span className="flex items-center gap-3">
                  <span className="w-14">{fmtMoney(part * 100)}%</span>
                  <span aria-hidden className="h-1 flex-1 overflow-hidden rounded-full bg-surface-2 max-sm:hidden">
                    <span className="block h-full rounded-full bg-accent" style={{ width: `${part * 100}%` }} />
                  </span>
                </span>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}
