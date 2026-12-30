"use client";

import { EmptyState, Table, TableContainer, TBody, Td, TdLink, Th, THead, Tr, useMore } from "@/shared/ui";
import { fmtDateTime, fmtDateTimeYear, fmtMoney, fmtPrice } from "@/shared/lib/format";
import { explorerTxUrl } from "@/shared/config";
import type { ApiTrade } from "@/lib/api/client";

export function RecentTrades({ trades }: { trades: ApiTrade[] }) {
  const { shown, more } = useMore(trades, 4);

  if (trades.length === 0) {
    return <EmptyState title="No trades yet" description="Orders that are filled show here, the latest first." />;
  }

  return (
    <TableContainer footer={more}>
      <Table>
        <THead>
          <Tr>
            <Th>Time</Th>
            <Th>Price</Th>
            <Th>Size</Th>
            <Th aria-label="Transaction" />
          </Tr>
        </THead>
        <TBody>
          {shown.map((t) => (
            <Tr key={t.id}>
              <Td className="text-ink-subtle">
                <time dateTime={t.at} title={fmtDateTimeYear(t.at)}>
                  {fmtDateTime(t.at)}
                </time>
              </Td>
              <Td>{fmtPrice(t.price)}</Td>
              <Td>{fmtMoney(t.size)}</Td>
              <TdLink href={explorerTxUrl(t.txHash)} label="View transaction" />
            </Tr>
          ))}
        </TBody>
      </Table>
    </TableContainer>
  );
}
