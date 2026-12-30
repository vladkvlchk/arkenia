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
  useMore,
  type Sorting,
} from "@/shared/ui";
import { fmtMoney, fmtPrice, truncateAddress } from "@/shared/lib/format";
import type { ApiOrder } from "@/lib/api/client";
import { Side } from "./side";

interface RestingOrdersProps {
  /** Of other people. */
  orders: ApiOrder[];
  /** Opens the window that takes one of them. */
  onTake: (order: ApiOrder) => void;
}

/** What can be bought or sold right away. Anyone can fill a signed order, in part or as a whole. */
export function RestingOrders({ orders, onTake }: RestingOrdersProps) {
  const [sorting, setSorting] = useState<Sorting<"side" | "price" | "remaining">>({ by: "side", descending: true });
  const { shown, more } = useMore(sorting.by === "side" ? bestFirst(orders) : sortRows(orders, sorting), 10);

  if (orders.length === 0) {
    return (
      <EmptyState
        title="Nobody else has an order here"
        description="Orders of other investors show here. You can fill any of them, in part or as a whole."
      />
    );
  }

  return (
    <TableContainer footer={more}>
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
            <Th className="max-sm:hidden">Maker</Th>
            <Th aria-label="Fill" />
          </Tr>
        </THead>
        <TBody>
          {shown.map((o) => (
            <Tr key={o.id}>
              <Td>
                <Side side={o.side} />
              </Td>
              <Td>{fmtPrice(o.price)}</Td>
              <Td>{fmtMoney(o.remaining)}</Td>
              <Td className="text-ink-subtle max-sm:hidden" title={o.maker}>
                {truncateAddress(o.maker)}
              </Td>
              <Td className="w-0 text-right">
                <Button variant="secondary" onClick={() => onTake(o)}>
                  {o.side === "ask" ? "Buy" : "Sell"}
                </Button>
              </Td>
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}

/** Bids and then asks, the best offer of each at the top. */
function bestFirst(orders: ApiOrder[]) {
  const bids = orders.filter((o) => o.side === "bid").sort((a, b) => b.price - a.price);
  const asks = orders.filter((o) => o.side === "ask").sort((a, b) => a.price - b.price);
  return [...bids, ...asks];
}
