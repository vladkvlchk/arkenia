import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";

const PICTURE = join(__dirname, "opengraph-image.jpg");

/** Width and height, from the part of a JPEG that begins its picture. */
function sizeOf(path: string): [number, number] {
  const bytes = readFileSync(path);
  for (let at = 2; at < bytes.length; at += 2 + bytes.readUInt16BE(at + 2)) {
    const marker = bytes[at + 1];
    if (marker >= 0xc0 && marker <= 0xc2) return [bytes.readUInt16BE(at + 7), bytes.readUInt16BE(at + 5)];
  }
  throw new Error("not a JPEG");
}

// WhatsApp shows nothing for a picture over 300 KB, and the others cut one that has another shape.
it("has a picture for links that every messenger takes", () => {
  expect(sizeOf(PICTURE)).toEqual([1200, 630]);
  expect(statSync(PICTURE).size).toBeLessThan(300 * 1024);
});
