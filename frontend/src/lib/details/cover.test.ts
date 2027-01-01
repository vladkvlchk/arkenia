import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { coverUrl, MAX_COVER_BYTES, readCover } from "./cover";

/** What the browser makes of a file. Here it leaves it as it is, unless a test says something else. */
const { shrink } = vi.hoisted(() => ({ shrink: vi.fn() }));
vi.mock("./shrink", () => ({ shrink }));
beforeEach(() => void shrink.mockReset().mockImplementation(async (file: Blob) => file));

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
  ])("accepts %s by its content, whatever the file claims", async (_, bytes) => {
    shrink.mockResolvedValue(new Blob(["small"], { type: "image/webp" }));

    expect(await readCover(file(bytes, "cover.txt", "text/plain"))).toMatchObject({ type: "image/webp", fileName: "cover.txt" });
  });

  it.each([
    ["an SVG, which can carry a script", [...new TextEncoder().encode("<svg onload='x'/>")]],
    ["a GIF", [...new TextEncoder().encode("GIF89a")]],
    ["an iPhone photo that was not converted", [0, 0, 0, 24, ...new TextEncoder().encode("ftypheic")]],
    ["an empty file", []],
  ])("refuses %s", async (_, bytes) => {
    await expect(readCover(file(bytes))).rejects.toMatchObject({ title: "Image type not supported" });
    expect(shrink).not.toHaveBeenCalled();
  });

  it("refuses one that the browser cannot open", async () => {
    shrink.mockRejectedValue(new DOMException("The source image cannot be decoded.", "EncodingError"));

    await expect(readCover(file(PNG))).rejects.toMatchObject({ title: "The image could not be opened" });
  });

  // A photo of 20 MB is a small picture once it has been shrunk.
  it("holds the limit against what goes up, and not against the file", async () => {
    const weighing = (size: number) => shrink.mockResolvedValue(new Blob([new Uint8Array(size)], { type: "image/webp" }));
    const photo = file(new Uint8Array([...JPEG, ...new Uint8Array(MAX_COVER_BYTES)]));

    weighing(MAX_COVER_BYTES);
    expect((await readCover(photo)).bytes.byteLength).toBe(MAX_COVER_BYTES);
    weighing(MAX_COVER_BYTES + 1);
    await expect(readCover(photo)).rejects.toMatchObject({ title: "Image too large" });
  });

  // The server hashes the bytes it receives and compares: one different digit and it refuses.
  it("names the image by the SHA-256 of its bytes", async () => {
    shrink.mockResolvedValue(new Blob([new Uint8Array(WEBP)], { type: "image/webp" }));
    const { digest, bytes } = await readCover(file(PNG));

    expect([...new Uint8Array(bytes)]).toEqual(WEBP);
    expect(digest).toBe(createHash("sha256").update(Buffer.from(WEBP)).digest("hex"));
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
