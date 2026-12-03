import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { coverUrl, MAX_COVER_BYTES, readCover } from "./cover";

const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG = [0xff, 0xd8, 0xff, 0xe0];
const WEBP = [0x52, 0x49, 0x46, 0x46, 1, 2, 3, 4, 0x57, 0x45, 0x42, 0x50];

const file = (bytes: number[] | Uint8Array, name = "cover.png", type = "image/png") =>
  new File([new Uint8Array(bytes)], name, { type });

describe("readCover", () => {
  it.each([
    ["image/png", PNG],
    ["image/jpeg", JPEG],
    ["image/webp", WEBP],
  ])("accepts %s by its content, whatever the file claims", async (type, bytes) => {
    expect((await readCover(file(bytes, "cover.txt", "text/plain"))).type).toBe(type);
  });

  it.each([
    ["an SVG, which can carry a script", [...new TextEncoder().encode("<svg onload='x'/>")]],
    ["a GIF", [...new TextEncoder().encode("GIF89a")]],
    ["an iPhone photo that was not converted", [0, 0, 0, 24, ...new TextEncoder().encode("ftypheic")]],
    ["an empty file", []],
  ])("refuses %s", async (_, bytes) => {
    await expect(readCover(file(bytes))).rejects.toMatchObject({ title: "Image type not supported" });
  });

  it("refuses an image above the limit, and takes one exactly at it", async () => {
    const image = (size: number) => {
      const bytes = new Uint8Array(size);
      bytes.set(PNG);
      return file(bytes);
    };
    await expect(readCover(image(MAX_COVER_BYTES + 1))).rejects.toMatchObject({ title: "Image too large" });
    expect((await readCover(image(MAX_COVER_BYTES))).type).toBe("image/png");
  });

  // The server hashes the bytes it receives and compares: one different digit and it refuses.
  it("names the image by the SHA-256 of its bytes", async () => {
    const { digest } = await readCover(file(PNG));
    expect(digest).toBe(createHash("sha256").update(Buffer.from(PNG)).digest("hex"));
  });
});

describe("coverUrl", () => {
  // A new address on every render would make the browser load the image again every time.
  it("is the same for the same image", async () => {
    const image = await readCover(file(PNG));
    const again = await readCover(file(PNG));
    expect(coverUrl(image)).toBe(coverUrl(again));
  });
});
