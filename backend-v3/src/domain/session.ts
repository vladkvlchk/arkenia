/** Who somebody is, for what needs no signature of its own. */

import type { Address } from "./types.js";

/** What a wallet signs to say so, in the form of EIP-4361. */
export interface SignIn {
  /** The host of the site that asked for it. A wallet shows it, and warns when it is not the one that is open. */
  domain: string;
  account: Address;
  chainId: number;
  /** Different in each message, so that none of them counts twice. */
  nonce: string;
  issuedAt: Date;
}

/** Somebody signed in, in one browser. */
export interface Session {
  /** SHA-256 of the token. The token itself is only in that browser. */
  tokenHash: string;
  account: Address;
  nonce: string;
  createdAt: Date;
  expiresAt: Date;
}
