import { api, ApiError } from "@/lib/api/client";
import type { Order } from "@/lib/hooks/premarket";

type Addr = `0x${string}`;

/** What the server calls things that are on the chain already, and that it has not read yet. */
const NOT_READ_YET = ["unknown_payout", "unknown_cohort", "unknown_campaign"];

/** The server stays up to 16 seconds behind the newest block on purpose, and reads the chain every 15 seconds. */
const PATIENCE_MS = 60_000;
const PAUSE_MS = 4_000;

/**
 * Puts a signed order into the order book.
 *
 * The form reads the chain, so it can know of a payout that the server has not read yet. The signature is good all the
 * same, and nobody should have to give it twice. So the order is sent again until the server has caught up.
 */
export async function submitOrder(campaign: Addr, order: Order, signature: Addr, onWait?: () => void) {
  const until = Date.now() + PATIENCE_MS;
  for (let attempt = 1; ; attempt++) {
    try {
      return await api.submitOrder(
        campaign,
        {
          maker: order.maker,
          isSell: order.isSell,
          cohortId: order.cohortId.toString(),
          shareAmount: order.shareAmount.toString(),
          usdcAmount: order.usdcAmount.toString(),
          nonce: order.nonce.toString(),
          deadline: order.deadline.toString(),
          accRay: order.accRay.toString(),
        },
        signature
      );
    } catch (error) {
      const isLate = error instanceof ApiError && NOT_READ_YET.includes(error.code);
      if (!isLate || Date.now() >= until) throw error;
      if (attempt === 1) onWait?.();
      await new Promise((resolve) => setTimeout(resolve, PAUSE_MS));
    }
  }
}
