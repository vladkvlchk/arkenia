import { describe, expect, it } from "vitest";
import type { Campaign } from "@/entities/campaign";
import type { AccountPosition } from "@/lib/api/client";
import { toHolding } from "./holding";

const POSITION: AccountPosition = {
  campaignAddress: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
  campaignName: "As the server has it",
  status: "returning",
  refundable: 10,
  accrued: 5,
  totalClaimable: 25,
  cohorts: [
    { index: 1, shares: 0.1, claimable: 20 },
    { index: 2, shares: 0.2, claimable: 0 },
  ],
};

describe("toHolding", () => {
  // The list of campaigns has the names this browser is still publishing. The positions do not.
  it("calls the campaign as every other page does", () => {
    const campaign = { name: "Just renamed", coverUrl: "https://covers.test/a", poolClosed: true } as Campaign;

    expect(toHolding(POSITION, campaign)).toMatchObject({
      name: "Just renamed",
      coverUrl: "https://covers.test/a",
      status: "Closed",
    });
  });

  it("does without the list of campaigns, and does not make up a status", () => {
    expect(toHolding(POSITION)).toMatchObject({ name: "As the server has it", status: "", coverUrl: undefined });
  });

  it("adds up the shares, and keeps apart what belongs to no round", () => {
    expect(toHolding(POSITION)).toMatchObject({
      shares: 0.3,
      claimable: 25,
      accrued: 5,
      rounds: [
        { index: 1, yourShares: 0.1, yourClaimable: 20 },
        { index: 2, yourShares: 0.2, yourClaimable: 0 },
      ],
    });
  });
});
