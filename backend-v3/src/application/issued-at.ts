/** When a creator signed something, and whether that is recent enough to count. */

import { DomainError } from "../domain/errors.js";

/**
 * How old a signature may be. This only limits how long an unused signature stays valid: it is not what stops one
 * from being used twice. A day lets the creator's browser keep trying through an outage without asking again.
 */
export const AUTH_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/**
 * How far ahead of ours the signer's clock may be. Kept short: details stamped in the future would block every later
 * change to them until that moment.
 */
export const AUTH_MAX_AHEAD_MS = 10 * 60 * 1000;

export function readIssuedAt(value: string): Date {
  const issuedAt = new Date(value);
  const age = Date.now() - issuedAt.getTime();
  if (Number.isNaN(age)) throw new DomainError("stale_auth", "issuedAt must be an ISO-8601 time");
  if (age > AUTH_MAX_AGE_MS || age < -AUTH_MAX_AHEAD_MS) {
    throw new DomainError("stale_auth", "the signature is too old, or stamped in the future: sign again");
  }
  return issuedAt;
}
