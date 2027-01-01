"use client";

import { useState } from "react";
import {
  Button,
  EmptyState,
  sortRows,
  SortTh,
  Table,
  TableContainer,
  TBody,
  Td,
  Th,
  THead,
  Tr,
  type Sorting,
} from "@/shared/ui";
import { fmtDateTime, fmtDayMonth, fmtMoney, fmtPrice } from "@/shared/lib/format";
import type { ApiOrder } from "@/lib/api/client";
import { useCancelOrder } from "./cancel-dialog";
import { Side } from "./side";

interface OpenOrdersProps {
  /** The viewer's own. */
  orders: ApiOrder[];
  onCancelled: (orderId: string) => void;
}

/** What the viewer has in the book, and the way to take it out again. */
export function OpenOrders({ orders, onCancelled }: OpenOrdersProps) {
  const { cancel, dialog } = useCancelOrder(onCancelled);
  const [sorting, setSorting] = useState<Sorting<"price" | "remaining" | "deadline">>({ by: "deadline", descending: false });

  return (
    <>
      {orders.length === 0 ? (
        <EmptyState
          title="You have no open orders in this round"
          description="An order that you place waits here until it is filled or cancelled, until it expires, or until the creator pays this round."
        />
      ) : (
        <TableContainer>
          <Table>
            <THead>
              <Tr>
                <Th>Side</Th>
                <SortTh column="price" sorting={sorting} onSortingChange={setSorting}>
                  Price
                </SortTh>
                <SortTh column="remaining" sorting={sorting} onSortingChange={setSorting}>
                  Remaining
                </SortTh>
                <SortTh column="deadline" sorting={sorting} onSortingChange={setSorting} className="max-sm:hidden">
                  Expires
                </SortTh>
                <Th aria-label="Cancel" />
              </Tr>
            </THead>
            <TBody>
              {sortRows(orders, sorting).map((o) => (
                <Tr key={o.id}>
                  <Td>
                    <Side side={o.side} />
                    <span className="block text-xs text-ink-subtle sm:hidden">until {fmtDayMonth(o.deadline)}</span>
                  </Td>
                  <Td>{fmtPrice(o.price)}</Td>
                  <Td>{fmtMoney(o.remaining)}</Td>
                  <Td className="text-ink-subtle max-sm:hidden">{fmtDateTime(o.deadline)}</Td>
                  <Td className="w-0 text-right">
                    <Button
                      variant="secondary"
                      aria-label={`Cancel the ${o.side} at ${fmtPrice(o.price)}`}
                      onClick={() => cancel(o)}
                    >
                      Cancel
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </TableContainer>
      )}

      {dialog}
    </>
  );
}
