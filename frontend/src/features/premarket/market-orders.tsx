"use client";

import { Layers } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardHeader,
  CardTitle,
  EmptyState,
  Table,
  TBody,
  Td,
  Th,
  THead,
  Tr,
} from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { fmtNum } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { ApiOrder } from "@/lib/api/client";

interface MarketOrdersProps {
  /** Other makers' live orders for the selected cohort. */
  orders: ApiOrder[];
  /** Opens the fill dialog for one of them. */
  onTake: (order: ApiOrder) => void;
}

/**
 * The fillable side of the book: every resting order is a signed intent anyone
 * can settle on-chain via fillOrder, partially or in full.
 */
export function MarketOrders({ orders, onTake }: MarketOrdersProps) {
  const wallet = useWallet();
  const connected = wallet.status === "connected";

  return (
    <Card>
      <CardHeader>
        <CardTitle>Resting orders</CardTitle>
        <span className="t-label">{orders.length} fillable</span>
      </CardHeader>
      {orders.length === 0 ? (
        <EmptyState
          icon={Layers}
          title="No orders from other makers"
          description="Signed orders from other believers appear here — fill any of them on-chain, partially or in full."
        />
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <THead>
              <Tr className="hover:bg-transparent">
                <Th>Side</Th>
                <Th numeric>Price</Th>
                <Th numeric>Remaining</Th>
                <Th>Maker</Th>
                <Th aria-label="Fill" />
              </Tr>
            </THead>
            <TBody>
              {orders.map((o) => (
                <Tr key={o.id}>
                  <Td>
                    <Badge variant={o.side === "bid" ? "success" : "danger"}>
                      {o.side === "bid" ? "Bid" : "Ask"}
                    </Badge>
                  </Td>
                  <Td numeric>
                    {o.price.toFixed(3)} <span className="text-ink-subtle">{TOKEN_SYMBOL}</span>
                  </Td>
                  <Td numeric>{fmtNum(o.remaining)}</Td>
                  <Td className="text-[13px] text-ink-muted">
                    {o.maker.slice(0, 6)}…{o.maker.slice(-4)}
                  </Td>
                  <Td numeric className="py-2">
                    <Button
                      variant="secondary"
                      size="sm"
                      disabled={!connected}
                      onClick={() => onTake(o)}
                    >
                      {o.side === "ask" ? "Buy" : "Sell"}
                    </Button>
                  </Td>
                </Tr>
              ))}
            </TBody>
          </Table>
        </div>
      )}
    </Card>
  );
}
