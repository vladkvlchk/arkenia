import { describe, expect, it } from "vitest";
import { nameOf, roundOf } from "./activity-type";

describe("roundOf", () => {
  it.each([
    ["return", 2, "round 2"],
    ["return", undefined, "all rounds"],
    ["claim", undefined, undefined],
    ["buy", 1, "round 1"],
  ] as const)("says of a %s with the round %s: %s", (type, cohortIndex, expected) => {
    expect(roundOf({ type, cohortIndex })).toBe(expected);
  });
});

describe("nameOf", () => {
  it("falls back to the server's own name for what it does not know", () => {
    expect(nameOf({ type: "sell" })).toBe("Sold shares");
    expect(nameOf({ type: "airdrop" as "sell" })).toBe("airdrop");
  });
});
