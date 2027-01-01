import type { ApiOrder } from "@/lib/api/client";
import type { Order } from "@/lib/hooks/premarket";

/** The order as its maker signed it, for the contract. The server keeps the numbers as text. */
export function fillable({ fill: { order } }: Pick<ApiOrder, "fill">): Order {
  return {
    maker: order.maker,
    isSell: order.isSell,
    cohortId: BigInt(order.cohortId),
    shareAmount: BigInt(order.shareAmount),
    usdcAmount: BigInt(order.usdcAmount),
    nonce: BigInt(order.nonce),
    deadline: BigInt(order.deadline),
    accRay: BigInt(order.accRay),
  };
}
