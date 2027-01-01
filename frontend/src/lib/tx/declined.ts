/** The parts of an error, whoever made it, that say what happened. */
export interface Cause {
  name?: string;
  code?: number | string;
  message?: string;
  shortMessage?: string;
  details?: string;
  cause?: unknown;
  /** viem's decoded reason for which a contract refused. */
  data?: { errorName?: string };
}

/** An error and the ones it was made from, outermost first. wagmi and viem wrap what a wallet says. */
export function causes(error: unknown): Cause[] {
  const found: Cause[] = [];
  for (let e = error; e && typeof e === "object" && found.length < 10; e = (e as Cause).cause) found.push(e as Cause);
  return found;
}

/** Why the contract refused, by the name of its own error. Undefined for everything else that can go wrong. */
export const refusal = (error: unknown) => causes(error).find((e) => e.data?.errorName)?.data?.errorName;

/** Not every wallet uses the code that EIP-1193 has for this. */
const REFUSAL = /\buser (rejected|denied|declined|cancell?ed|disapproved)\b|\brejected by (the )?user\b/i;

/** The person said no in their wallet. */
export function isDeclined(error: unknown): boolean {
  return causes(error).some(
    (e) =>
      e.code === 4001 ||
      e.name === "UserRejectedRequestError" ||
      [e.message, e.shortMessage, e.details].some((text) => text && REFUSAL.test(text))
  );
}
