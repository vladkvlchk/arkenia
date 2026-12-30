"use client";

import { useState } from "react";
import Link from "next/link";
import {
  Button,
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
import { useTransaction } from "@/entities/transaction";
import { CampaignCell } from "@/entities/campaign";
import { ClaimDialog } from "@/features/investor/claim-dialog";
import { fmtMoney, sumTokens } from "@/shared/lib/format";
import type { Holding } from "./holding";

const STEP = 10;

/** What an account has, by campaign. `isOwn`: with the way to take the profit. */
export function PositionsTable({ holdings, isOwn }: { holdings: Holding[]; isOwn: boolean }) {
  const [sorting, setSorting] = useState<Sorting<"status" | "refundable" | "shares" | "claimable">>({
    by: "claimable",
    descending: true,
  });
  const rows = sortRows(holdings, sorting);
  const { shown, more } = useMore(rows, STEP);
  const sort = { sorting, onSortingChange: setSorting };

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <Th className="lg:w-[393px]">Campaign</Th>
            <SortTh column="status" text {...sort} className="max-md:hidden lg:w-[136px]">
              Status
            </SortTh>
            <SortTh column="refundable" {...sort} className="max-sm:hidden lg:w-[156px]">
              Refundable
            </SortTh>
            <SortTh column="shares" {...sort} className="max-sm:hidden lg:w-[156px]">
              Shares
            </SortTh>
            <SortTh column="claimable" {...sort}>
              Claimable
            </SortTh>
            <Th aria-label="Actions" />
          </Tr>
        </THead>
        <TBody>
          {/* Once its profit is claimed, a row moves down. It must not leave: the window that says so is its own. */}
          {rows.map((h, i) => (
            <Tr key={h.address} hidden={i >= shown.length}>
              <CampaignCell
                campaign={h}
                note={<span className="sm:hidden">{fmtMoney(sumTokens([h.refundable, h.shares]))} invested</span>}
              />
              <Td className="max-md:hidden">{h.status}</Td>
              <Td className="max-sm:hidden">
                <Figure zero={h.refundable === 0}>{fmtMoney(h.refundable)}</Figure>
              </Td>
              <Td className="max-sm:hidden">
                <Figure zero={h.shares === 0}>{fmtMoney(h.shares)}</Figure>
              </Td>
              <Td>
                <Figure zero={h.claimable === 0}>{fmtMoney(h.claimable)}</Figure>
              </Td>
              <Td className="w-0">
                <div className="flex justify-end gap-2">
                  {isOwn && <Claim holding={h} />}
                  <Button variant="secondary" asChild className="max-sm:hidden">
                    <Link href={`/campaign/${h.address}`} aria-label={`Details: ${h.name}`}>
                      Details
                    </Link>
                  </Button>
                </div>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

/** With a window of its own for each row. It stays when there is nothing left to claim: it is the one that says so. */
function Claim({ holding: { address, name, claimable, rounds, accrued } }: { holding: Holding }) {
  const tx = useTransaction();
  return (
    <>
      {claimable > 0 && (
        <Button onClick={tx.open} aria-label={`Claim from ${name}`}>
          Claim
        </Button>
      )}
      <ClaimDialog tx={tx} address={address} campaignName={name} rounds={rounds} accrued={accrued} />
    </>
  );
}
