/**
 * Signing in. A wallet signs one message, and its browser gets a token to write comments with, so that not every
 * word and every like needs a signature. A token can do nothing else: orders, campaign details and updates carry
 * a signature of their own, each.
 */

import { createHash, randomBytes } from "node:crypto";
import { DomainError } from "../domain/errors.js";
import type { Session } from "../domain/session.js";
import type { Address, Hex } from "../domain/types.js";
import { chainAnswer } from "./chain-answer.js";
import type { Logger, PersonalSignVerifier, SessionStore, SignInReader } from "./ports.js";

const DAY_MS = 24 * 60 * 60 * 1000;
export const SESSION_MS = 30 * DAY_MS;

/**
 * How far from now a message may be dated, before or after. It is this much because clocks are often wrong by
 * hours, and it can be, because a message counts once.
 */
export const SIGN_IN_WINDOW_MS = DAY_MS;

export interface OpenSession {
  token: string;
  account: Address;
  expiresAt: Date;
}

export class Sessions {
  constructor(
    private readonly store: SessionStore,
    private readonly messages: SignInReader,
    private readonly verifier: PersonalSignVerifier,
    private readonly chainId: number,
    /** Hosts of the sites whose messages count here. Null: of any site. */
    private readonly sites: readonly string[] | null,
    private readonly log: Logger
  ) {}

  async open(message: string, signature: Hex): Promise<OpenSession> {
    const signIn = this.messages.read(message);
    if (!signIn) throw new DomainError("invalid_sign_in", "this is not a message to sign in with (EIP-4361)");
    const { account, domain, chainId, nonce, issuedAt } = signIn;
    if (this.sites && !this.sites.includes(domain)) {
      throw new DomainError("invalid_sign_in", `this message is for ${domain}`);
    }
    if (chainId !== this.chainId) throw new DomainError("invalid_sign_in", `this message is for chain ${chainId}`);
    const now = new Date();
    if (Math.abs(now.getTime() - issuedAt.getTime()) > SIGN_IN_WINDOW_MS) {
      throw new DomainError("stale_auth", "this message is dated too far from now: sign a new one");
    }
    if (!(await chainAnswer(this.verifier.verify(account, message, signature)))) {
      throw new DomainError("invalid_signature", "the signature is not from the account in the message");
    }

    const token = randomBytes(32).toString("base64url");
    const session: Session = {
      tokenHash: sha256(token),
      account,
      nonce,
      createdAt: now,
      expiresAt: new Date(now.getTime() + SESSION_MS),
    };
    if (!(await this.store.add(session))) {
      throw new DomainError("stale_auth", "this message has been used: sign a new one");
    }
    this.log.info({ account }, "signed in");
    // By then a message is too old to be used again.
    await this.store.forget(new Date(now.getTime() - 2 * SIGN_IN_WINDOW_MS));
    return { token, account, expiresAt: session.expiresAt };
  }

  /** Whose token this is. */
  async accountOf(token: string | undefined): Promise<Address> {
    const session = token ? await this.store.find(sha256(token)) : null;
    if (!session || session.expiresAt <= new Date()) throw new DomainError("signed_out", "sign in first");
    return session.account;
  }

  async close(token: string): Promise<void> {
    await this.store.end(sha256(token), new Date());
  }
}

const sha256 = (text: string): string => createHash("sha256").update(text).digest("hex");
