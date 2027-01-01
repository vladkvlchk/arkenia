import type { Links } from "@/entities/campaign";

export type Address = `0x${string}`;
export type Hex = `0x${string}`;

/**
 * Where one change to a campaign's details (name, description, links, cover) is on its way from the
 * form to the server. The change is kept in this browser until the server has all of it.
 *
 *   create form ─► wallet ─► mining ─► signing ─► saving ─► cover ─► done
 *   edit form ───────────────────────► signing
 *
 * Only `wallet` and `signing` wait for a person. The other steps go on by themselves, in any tab
 * and after a reload.
 */
export type Stage =
  | "wallet" // the creation transaction has not been sent yet
  | "mining" // it has been sent, and is not in a block yet
  | "signing" // the campaign exists; its creator has not signed these details yet
  | "saving" // signed: name and description are on their way to the server
  | "cover" // name and description are public; the image is on its way
  | "done"; // the server has everything

/** Why a change is not moving. */
export type Problem =
  // a person has to act
  | "declined" // the signature request was refused, or the wallet failed
  | "wrong-wallet" // the connected wallet is not the campaign's creator
  | "expired" // the signature got too old before the server took it
  | "text-rejected" // the server will never take this name or description
  | "cover-rejected" // the server will never take this image
  // it will pass by itself
  | "unreachable" // the server does not answer
  | "too-many" // the server takes no more changes to this campaign today
  | "not-visible" // the server has not seen the new campaign yet
  | "storage-off"; // the server has nowhere to put images right now

export type CoverChange =
  | { kind: "keep" }
  | { kind: "none" }
  | { kind: "set"; digest: string; type: string; bytes: ArrayBuffer; fileName?: string };

export interface PendingDetails {
  id: string;
  /** A new random value for every stored change: tells one version of a record from another. */
  rev: string;
  chainId: number;
  /** The wallet that has to sign: the campaign's creator. */
  creator: Address;
  name: string;
  description: string;
  /** Absent when nobody was asked for them: whatever the server has then stays. */
  links?: Links;
  cover: CoverChange;
  stage: Stage;
  createdAt: number;
  /** The creation transaction. Absent when an existing campaign is edited. */
  txHash?: Hex;
  /** Lowercase. Known from `signing` on. */
  campaign?: Address;
  /** When the server's version was signed, at the moment this change was started. 0 if it had none. */
  basedOn: number;
  issuedAt?: string;
  signature?: Hex;
  doneAt?: number;

  // ── How the current step is going. Kept in memory only: after a reload it starts afresh. ──
  problem?: Problem;
  /** Failed tries of the current step in a row. */
  attempt: number;
  /** When to try the current step again. */
  retryAt: number;
  /** The wallet is showing a signature request right now. */
  prompting?: boolean;
}

/** What a record is created from. */
export type NewDetails = Pick<PendingDetails, "creator" | "name" | "description" | "links" | "cover">;
