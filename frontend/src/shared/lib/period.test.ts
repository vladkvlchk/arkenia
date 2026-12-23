import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { isWithin } from "./period";

beforeEach(() => void vi.useFakeTimers({ now: new Date("2026-03-15T12:00:00.000Z") }));
afterEach(() => vi.useRealTimers());

describe("isWithin", () => {
  it("counts whole days back from now", () => {
    expect(isWithin("2026-03-08T12:00:00.000Z", "7")).toBe(true);
    expect(isWithin("2026-03-08T11:59:59.000Z", "7")).toBe(false);
    expect(isWithin("2026-03-08T11:59:59.000Z", "30")).toBe(true);
  });

  // What has just been mined may be dated a moment after this computer's clock.
  it("takes in what is dated a little ahead", () => {
    expect(isWithin("2026-03-15T12:00:30.000Z", "7")).toBe(true);
  });

  it("knows an undated thing only as part of all time", () => {
    expect(isWithin("", "all")).toBe(true);
    expect(isWithin("", "90")).toBe(false);
  });
});
