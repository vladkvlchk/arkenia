/**
 * What happens to a change after each step. Pure: no network, no clock, no storage. Everything
 * that can go wrong on the way to the server is decided here.
 */

import { ApiError } from "../api/client";
import type { Address, PendingDetails, Problem } from "./types";

/** The creation transaction is final and made no campaign. */
export class CreationFailed extends Error {
  constructor(public readonly reason: "reverted" | "replaced") {
    super(
      reason === "reverted"
        ? "The transaction failed, so no campaign was created."
        : "The transaction was cancelled or replaced in the wallet, so no campaign was created."
    );
    this.name = "CreationFailed";
  }
}

export type Next =
  /** Go to another stage, or stop where it is until a person acts. */
  | { do: "move"; change: Partial<PendingDetails> }
  /** Try the same step again later. */
  | { do: "wait"; problem?: Problem; delay: number }
  /** Nothing more to do for this change. */
  | { do: "forget"; because: "superseded" | "not-created" };

const SECOND = 1_000;
const MINUTE = 60 * SECOND;
const DAY = 24 * 60 * MINUTE;

export const KEEP_DONE_MS = MINUTE; // long enough for every screen to have read it from the server
export const KEEP_UNSENT_MS = 7 * DAY;
export const KEEP_MS = 30 * DAY;

/** After this many refusals in a row (about 3 minutes), look again at what the transaction did. */
export const RECHECK_AFTER = 8;

const QUICK = { first: 1.5 * SECOND, max: MINUTE };
/** Storage comes back when somebody repairs it, not within seconds. */
const SLOW = { first: MINUTE, max: 5 * MINUTE };

/** Doubles with every try, up to `max`; spread out so that not all browsers come back at once. */
export function backoff(attempt: number, { first, max } = QUICK, random = Math.random()): number {
  return Math.min(max, first * 2 ** attempt) * (0.75 + random * 0.5);
}

export function isExpired(record: PendingDetails, now: number): boolean {
  if (record.stage === "done") return now - (record.doneAt ?? 0) > KEEP_DONE_MS;
  return now - record.createdAt > (record.campaign ? KEEP_MS : KEEP_UNSENT_MS);
}

// ─────────────────────────── mining ───────────────────────────

export function afterMining(record: PendingDetails, campaign: Address): Next {
  // Back here to check a campaign the server cannot find: still the same one, so the signature
  // still counts. A re-organised chain may have given it another address, and then it does not.
  const stillSigned = record.signature && record.campaign === campaign.toLowerCase();
  return {
    do: "move",
    change: {
      campaign: campaign.toLowerCase() as Address,
      ...(stillSigned ? { stage: "saving" } : { stage: "signing", signature: undefined, issuedAt: undefined }),
    },
  };
}

export function afterMiningError(record: PendingDetails, error: unknown): Next {
  if (error instanceof CreationFailed) return { do: "forget", because: "not-created" };
  // Not found yet, or the RPC failed. Both look the same from here, and both pass.
  return { do: "wait", delay: backoff(record.attempt) };
}

// ─────────────────────────── saving ───────────────────────────

export function afterSaving(record: PendingDetails, now: number): Next {
  return {
    do: "move",
    change: record.cover.kind === "set" ? { stage: "cover" } : { stage: "done", doneAt: now },
  };
}

export function afterSavingError(record: PendingDetails, error: unknown): Next {
  const signAgain = (problem: Problem): Next => ({
    do: "move",
    // `issuedAt` stays: the next signature has to be newer than this one.
    change: { stage: "signing", signature: undefined, problem },
  });

  switch (codeOf(error)) {
    case "superseded":
      return { do: "forget", because: "superseded" };
    case "stale_auth":
      return signAgain("expired");
    case "not_angel":
      return signAgain("wrong-wallet");
    case "invalid_metadata":
      return signAgain("text-rejected");
    case "too_many_changes":
      return { do: "wait", problem: "too-many", delay: backoff(record.attempt, SLOW) };
    case "unknown_campaign":
      if (record.txHash && record.attempt >= RECHECK_AFTER) return { do: "move", change: { stage: "mining" } };
      return { do: "wait", problem: "not-visible", delay: backoff(record.attempt) };
    default:
      // 400: the server read the request and will not take it, now or later.
      if (statusOf(error) === 400) return signAgain("text-rejected");
      return { do: "wait", problem: "unreachable", delay: backoff(record.attempt) };
  }
}

// ─────────────────────────── cover ───────────────────────────

export function afterCover(now: number): Next {
  return { do: "move", change: { stage: "done", doneAt: now } };
}

export function afterCoverError(record: PendingDetails, error: unknown, now: number): Next {
  switch (codeOf(error)) {
    case "cover_mismatch":
      // The server does not expect this image: it lost the signed text (restored from a backup),
      // or holds a newer one. Sending the text again settles which of the two it is.
      return {
        do: "move",
        change: { stage: "saving", attempt: record.attempt + 1, retryAt: now + backoff(record.attempt, SLOW) },
      };
    case "storage_unconfigured":
    case "storage_unavailable":
    case "http_404": // an older server, which does not take covers this way
      return { do: "wait", problem: "storage-off", delay: backoff(record.attempt, SLOW) };
    default:
      // 413: too large, for the server or for a proxy in front of it. 415: not a type we store.
      if (statusOf(error) === 413 || statusOf(error) === 415) {
        return { do: "move", change: { problem: "cover-rejected", retryAt: Infinity } };
      }
      return { do: "wait", problem: "unreachable", delay: backoff(record.attempt) };
  }
}

// ─────────────────────────── helpers ───────────────────────────

/** An ISO time as a number; 0 for none. */
export const timeOf = (iso: string | undefined): number => (iso && Date.parse(iso)) || 0;

const codeOf = (error: unknown) => (error instanceof ApiError ? error.code : undefined);
const statusOf = (error: unknown) => (error instanceof ApiError ? error.status : undefined);
