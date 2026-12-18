import { describe, expect, it } from "vitest";
import { campaignMeta, isDerivedName } from "./metadata";

const UNKNOWN = "0x1234567890abcdef1234567890abcdef12345678";
const OTHER = "0xce9ce282137528c916a15ad5542403bff51845ca";

describe("campaignMeta", () => {
  it("derives a name from the address when nothing is stored", () => {
    expect(campaignMeta(UNKNOWN)).toEqual({
      name: "Campaign 0x1234…5678",
      description: "",
    });
  });

  // Reached on the campaign route before the address param resolves.
  it("falls back to a generic name with no address at all", () => {
    expect(campaignMeta(undefined)).toEqual({ name: "Campaign Campaign", description: "" });
  });
});

describe("isDerivedName", () => {
  // The backend makes the same name from the address. If the two drift apart, a campaign without a
  // name looks as if its creator had named it that.
  it("recognises the name that the backend makes", () => {
    const backendName = `Campaign ${UNKNOWN.slice(0, 6)}…${UNKNOWN.slice(-4)}`;
    expect(isDerivedName(UNKNOWN, backendName)).toBe(true);
    expect(isDerivedName(UNKNOWN.toUpperCase().replace("0X", "0x"), backendName)).toBe(true);
  });

  it("leaves every other name alone", () => {
    expect(isDerivedName(UNKNOWN, "Campaign")).toBe(false);
    expect(isDerivedName(OTHER, `Campaign ${UNKNOWN.slice(0, 6)}…${UNKNOWN.slice(-4)}`)).toBe(false);
  });
});
