/** What a creator tells those who have put money in. */

import type { Address, SignedMessage } from "./types.js";

export const UPDATE_MAX = 2000;

export interface Update {
  id: number;
  campaign: Address;
  signer: Address;
  body: string;
  /** When the server took it. */
  createdAt: Date;
  /** What the clock of the signer said. */
  issuedAt: Date;
  proof: SignedMessage;
}
