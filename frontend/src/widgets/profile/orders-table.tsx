"use client";

import { useState } from "react";
import {
  Button,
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
import { CampaignCell, type Campaign } from "@/entities/campaign";
import { Side } from "@/features/premarket/side";
import { fmtDate, fmtMoney, fmtPrice } from "@/shared/lib/format";
import type { ApiOrder } from "@/lib/api/client";

const STEP = 10;

interface OrdersTableProps {
  orders: ApiOrder[];
  /** What each of them is about. */
  campaignOf: (address: string) => Pick<Campaign, "address" | "name" | "coverUrl">;
  /** Only the one who placed an order can cancel it. */
  onCancel?: (order: ApiOrder) => void;
}

/** What an account has on offer, on the premarkets of all campaigns. */
export function OrdersTable({ orders, campaignOf, onCancel }: OrdersTableProps) {
  const [sorting, setSorting] = useState<Sorting<"side" | "remaining" | "price" | "total" | "placedAt">>({
    by: "placedAt",
    descending: true,
  });
  const rows = orders.map((o) => ({ ...o, total: o.remaining * o.price }));
  const { shown, more } = useMore(sortRows(rows, sorting), STEP);
  const sort = { sorting, onSortingChange: setSorting };

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <Th className="lg:w-[393px]">Campaign</Th>
            <SortTh column="side" text {...sort} className="max-sm:hidden lg:w-[100px]">
              Side
            </SortTh>
            <SortTh column="remaining" {...sort} className="lg:w-[146px]">
              Shares listed
            </SortTh>
            <SortTh column="price" {...sort} className="max-sm:hidden lg:w-[156px]">
              Price per share
            </SortTh>
            <SortTh column="total" {...sort} className="max-md:hidden">
              Total
            </SortTh>
            <SortTh column="placedAt" {...sort} className="max-lg:hidden">
              Listed
            </SortTh>
            {onCancel && <Th aria-label="Cancel" />}
          </Tr>
        </THead>
        <TBody>
          {shown.map((o) => {
            const campaign = campaignOf(o.campaignAddress);
            return (
              <Tr key={o.id}>
                <CampaignCell
                  campaign={campaign}
                  note={
                    <>
                      <span className="sm:hidden">
                        <Side side={o.side} />,{" "}
                      </span>
                      round {o.cohortIndex}
                    </>
                  }
                />
                <Td className="max-sm:hidden">
                  <Side side={o.side} />
                </Td>
                <Td>
                  {fmtMoney(o.remaining)}
                  <span className="block text-xs text-ink-subtle sm:hidden">at {fmtPrice(o.price)}</span>
                </Td>
                <Td className="max-sm:hidden">{fmtPrice(o.price)}</Td>
                <Td className="max-md:hidden">{fmtMoney(o.total)}</Td>
                <Td className="text-ink-subtle max-lg:hidden">{fmtDate(o.placedAt)}</Td>
                {onCancel && (
                  <Td className="w-0 text-right">
                    <Button
                      variant="secondary"
                      aria-label={`Cancel the ${o.side} at ${fmtPrice(o.price)} in ${campaign.name}`}
                      onClick={() => onCancel(o)}
                    >
                      Cancel
                    </Button>
                  </Td>
                )}
              </Tr>
            );
          })}
        </TBody>
      </Table>
    </TableContainer>
  );
}
