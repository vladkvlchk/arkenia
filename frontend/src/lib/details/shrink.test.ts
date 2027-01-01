import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { shrink } from "./shrink";

/** jsdom can neither open a picture nor draw one. This is as much of a browser as the code talks to. */
const browser = { width: 0, height: 0, isBroken: false, writes: ["image/png", "image/jpeg", "image/webp"] };
const paint = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn(), imageSmoothingQuality: "" };
let written: { type: string; width: number; height: number }[];

beforeEach(() => {
  Object.assign(browser, { width: 800, height: 600, isBroken: false, writes: ["image/png", "image/jpeg", "image/webp"] });
  written = [];
  vi.spyOn(HTMLImageElement.prototype, "naturalWidth", "get").mockImplementation(() => browser.width);
  vi.spyOn(HTMLImageElement.prototype, "naturalHeight", "get").mockImplementation(() => browser.height);
  HTMLImageElement.prototype.decode = async () => {
    if (browser.isBroken) throw new DOMException("The source image cannot be decoded.", "EncodingError");
  };
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(paint as never);
  vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (this: HTMLCanvasElement, callback, wanted) {
    // What a browser does with a type that it cannot write.
    const type = browser.writes.includes(wanted!) ? wanted! : "image/png";
    written.push({ type, width: this.width, height: this.height });
    callback(new Blob(["x"], { type }));
  });
});

afterEach(() => {
  vi.restoreAllMocks();
  Reflect.deleteProperty(HTMLImageElement.prototype, "decode");
});

async function size(width: number, height: number) {
  Object.assign(browser, { width, height });
  await shrink(new Blob(["photo"]));
  return [written.at(-1)!.width, written.at(-1)!.height];
}

describe("shrink", () => {
  it("makes the longest side 1600 pixels, and keeps the shape", async () => {
    expect(await size(3840, 2160)).toEqual([1600, 900]);
    expect(await size(3000, 4000)).toEqual([1200, 1600]);
    expect(await size(20_000, 3)).toEqual([1600, 1]);
  });

  it("does not blow up a small picture", async () => {
    expect(await size(1200, 904)).toEqual([1200, 904]);
  });

  it("writes a WebP", async () => {
    expect((await shrink(new Blob(["photo"]))).type).toBe("image/webp");
  });

  // Asked for a WebP, Safari gives a PNG, and that of a photo is larger than the photo.
  it("writes a JPEG where the browser cannot write a WebP, and nothing of it is black", async () => {
    browser.writes = ["image/png", "image/jpeg"];

    expect((await shrink(new Blob(["photo"]))).type).toBe("image/jpeg");
    expect(paint.fillStyle).toBe("#fff");
    expect(paint.fillRect.mock.invocationCallOrder[0]).toBeLessThan(paint.drawImage.mock.invocationCallOrder[0]);
  });

  it("fails with a file that the browser cannot open, and leaves nothing of it in the memory", async () => {
    browser.isBroken = true;
    const free = vi.spyOn(URL, "revokeObjectURL");

    await expect(shrink(new Blob(["photo"]))).rejects.toThrow("cannot be decoded");
    expect(free).toHaveBeenCalledTimes(1);
  });
});
