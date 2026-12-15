/**
 * Cover images: what the creator signs about one, and which files are accepted.
 */

export type CoverType = "image/png" | "image/jpeg" | "image/webp";

/** The `cover` line of a signed details message. */
export type CoverChoice =
  /** Use the image with this hash. The image itself is uploaded separately. */
  | { kind: "set"; digest: string }
  /** Leave the cover as it is. */
  | { kind: "keep" }
  /** Remove the cover. */
  | { kind: "none" };

const SET_RE = /^sha256:([0-9a-f]{64})$/;

/** Reads `keep`, `none` or `sha256:<64 hex digits>`; null for anything else. */
export function parseCoverChoice(line: string): CoverChoice | null {
  if (line === "keep" || line === "none") return { kind: line };
  const digest = SET_RE.exec(line)?.[1];
  return digest ? { kind: "set", digest } : null;
}

/**
 * The type of an image, read from its first bytes. The request's content type is only a claim:
 * trusting it would let any file be published under an image's name.
 */
export function sniffCoverType(bytes: Uint8Array): CoverType | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF", four bytes of length, "WEBP"
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes.subarray(8), [0x57, 0x45, 0x42, 0x50])
  ) {
    return "image/webp";
  }
  return null;
}

function startsWith(bytes: Uint8Array, prefix: number[]): boolean {
  return bytes.length >= prefix.length && prefix.every((byte, i) => bytes[i] === byte);
}
