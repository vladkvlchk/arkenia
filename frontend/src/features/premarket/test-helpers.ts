import type { LiveCohort } from "@/entities/campaign";
import type { ApiOrder } from "@/lib/api/client";

export const CAMPAIGN = "0xcE9ce282137528c916A15Ad5542403bfF51845ca" as const;
export const ME = "0x1234567890abcdef1234567890abcdef12345678" as const;
export const OTHER = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" as const;

/** A round of 10 000 shares, of which the viewer has this many. */
export const round = (index: number, yourShares = 0): LiveCohort => ({
  campaignAddress: CAMPAIGN,
  index,
  formedAt: "",
  totalShares: 10_000,
  returned: 0,
  yourShares,
  yourClaimable: 0,
  accRay: 0n,
});

/** An order in the book of round 2, of somebody else unless told otherwise: 100 shares at 1.5 USDC. */
export function order(change: Partial<ApiOrder> = {}): ApiOrder {
  const { side = "ask", maker = OTHER, price = 1.5, size = 100 } = change;
  return {
    id: `${side}-${price}`,
    campaignAddress: CAMPAIGN,
    cohortIndex: 2,
    side,
    price,
    size,
    filled: 0,
    remaining: size,
    status: "live",
    maker,
    placedAt: "2026-09-01T10:00:00.000Z",
    deadline: "2026-09-08T10:00:00.000Z",
    fill: {
      order: {
        maker,
        isSell: side === "ask",
        cohortId: "2",
        shareAmount: String(Math.round(size * 1e6)),
        usdcAmount: String(Math.round(size * price * 1e6)),
        nonce: "42",
        deadline: "1788000000",
        accRay: "0",
      },
      signature: "0xsignature",
    },
    ...change,
  };
}
