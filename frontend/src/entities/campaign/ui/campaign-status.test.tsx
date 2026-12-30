import { describe, expect, it } from "vitest";
import { isOpen } from "./campaign-status";

/** "Open" tells people that they can put money in. Where every deposit fails, it must not be said. */
describe("isOpen", () => {
  it.each([
    ["before the first round", { status: "open", poolClosed: false }, true],
    ["between two rounds", { status: "returning", poolClosed: false }, true],
    ["once the creator has closed the pool", { status: "open", poolClosed: true }, false],
    ["with a closed pool that still returns profit", { status: "returning", poolClosed: true }, false],
    ["when the server says it is over", { status: "closed", poolClosed: false }, false],
  ] as const)("%s", (_, campaign, open) => {
    expect(isOpen(campaign)).toBe(open);
  });
});
