import { sha256 } from "viem";
import { shrink } from "./shrink";
import type { CoverChange } from "./types";

/** Both limits mirror the backend's, so that a bad image is refused while it can still be changed. */
export const MAX_COVER_BYTES = 5 * 1024 * 1024;
export const COVER_TYPES = "image/png,image/jpeg,image/webp";

export type CoverImage = Extract<CoverChange, { kind: "set" }>;

export class CoverRefused extends Error {
  constructor(
    public readonly title: string,
    message: string
  ) {
    super(message);
    this.name = "CoverRefused";
  }
}

/** Reads, shrinks and checks a chosen file now: later, after a reload, the file itself is out of reach. */
export async function readCover(file: File): Promise<CoverImage> {
  if (!sniff(new Uint8Array(await file.slice(0, 12).arrayBuffer()))) {
    throw new CoverRefused("Image type not supported", "Please pick a PNG, JPEG or WebP image.");
  }
  const picture = await shrink(file).catch(() => {
    throw new CoverRefused("The image could not be opened", "The file may be damaged. Please pick another one.");
  });
  // The limit is for what goes up: a photo of 20 MB is a small picture by now.
  if (picture.size > MAX_COVER_BYTES) {
    throw new CoverRefused("Image too large", "It is over 5 MB even in a smaller size. Please pick another one.");
  }
  const bytes = await picture.arrayBuffer();
  const digest = sha256(new Uint8Array(bytes)).slice(2);
  return { kind: "set", type: picture.type, bytes, digest, fileName: file.name };
}

/** The real type, from the first bytes: a file name can say anything. */
function sniff(bytes: Uint8Array): "image/png" | "image/jpeg" | "image/webp" | undefined {
  const at = (offset: number, ...expected: number[]) => expected.every((byte, i) => bytes[offset + i] === byte);
  if (at(0, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (at(0, 0xff, 0xd8, 0xff)) return "image/jpeg";
  if (at(0, 0x52, 0x49, 0x46, 0x46) && at(8, 0x57, 0x45, 0x42, 0x50)) return "image/webp";
  return undefined;
}

// One address per image for the whole visit, or every render would load the image again. The few
// that a visit collects are freed with the page.
const urls = new Map<string, string>();

/** An address that shows an image which is not on the server yet. */
export function coverUrl({ digest, type, bytes }: CoverImage): string {
  let url = urls.get(digest);
  if (!url) urls.set(digest, (url = URL.createObjectURL(new Blob([bytes], { type }))));
  return url;
}
