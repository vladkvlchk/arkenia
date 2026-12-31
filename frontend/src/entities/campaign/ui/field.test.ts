import { describe, expect, it } from "vitest";
import { fieldOf } from "./field";

const NAMES = Array.from({ length: 400 }, (_, i) => `Campaign ${i}`);

describe("fieldOf", () => {
  // People know a campaign by its colour. It must not change from one page to the next.
  it("gives a name the same field wherever it stands", () => {
    for (const name of NAMES) expect(fieldOf(` ${name} `)).toBe(fieldOf(name));
  });

  it("uses all three, and blue for about a half", () => {
    const fields = NAMES.map(fieldOf);

    expect([...new Set(fields)].sort()).toEqual(["bg-field", "bg-field-2", "bg-field-3"]);
    expect(fields.filter((field) => field === "bg-field").length / NAMES.length).toBeCloseTo(0.5, 1);
  });

  it("has one for a campaign without a name", () => {
    expect(fieldOf("")).toBe("bg-field");
  });
});
