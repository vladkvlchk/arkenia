import { describe, expect, it } from "vitest";
import config from "../../../tailwind.config";
import { cn } from "./cn";

describe("cn", () => {
  // tailwind-merge guesses that an unknown `text-…` is a colour, so a size it was not told about takes the
  // colour with it, or is lost itself. Nothing fails: the text is just of the wrong size.
  it.each(Object.keys(config.theme!.extend!.fontSize!))("keeps a colour beside the size text-%s", (size) => {
    expect(cn(`text-${size}`, "text-ink")).toBe(`text-${size} text-ink`);
    expect(cn("text-ink", `text-${size}`)).toBe(`text-ink text-${size}`);
  });

  it("lets a later size win over an earlier one", () => {
    expect(cn("text-sm", "text-lead")).toBe("text-lead");
  });
});
