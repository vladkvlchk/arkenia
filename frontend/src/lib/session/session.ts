/**
 * Who this browser is signed in as. A comment is not worth a signature each time, so the wallet signs one message, and
 * the server gives a token for it. The token writes comments and nothing else: whatever moves money, and whatever a
 * creator says about a campaign, has a signature of its own.
 */

import { createSiweMessage, generateSiweNonce } from "viem/siwe";
import type { SafeStorage } from "@/shared/lib/storage";
import { ApiError, type api, type SessionDto } from "../api/client";

type Address = `0x${string}`;

interface Deps {
  server: Pick<typeof api, "signIn" | "signOut">;
  /** Opens the wallet. Must refuse if `account` is not the connected one. */
  signMessage: (account: Address, message: string) => Promise<`0x${string}`>;
  storage: SafeStorage;
  chainId: number;
  /** Where this page is. A wallet warns about a message that names another place. */
  site: () => Pick<Location, "host" | "origin">;
}

/** The sentence that a wallet shows. The rest of the message is for the server. */
const STATEMENT = "Sign in to Arkenia to write and like comments. This costs nothing and moves no money.";

/** A wallet on a phone can lose a request, and then never answers. After this time it can be asked again. */
const WALLET_ANSWERS_WITHIN_MS = 3 * 60_000;

/** The account did not sign in, so nothing was done. `cause` says why. */
export class NotSignedIn extends Error {
  constructor(cause: unknown) {
    super("not signed in", { cause });
    this.name = "NotSignedIn";
  }
}

export function createSessions({ server, signMessage, storage, chainId, site }: Deps) {
  /** Whatever waits for a wallet, it is asked once. */
  const asked = new Map<string, Promise<string>>();

  function find(account: Address): Pick<SessionDto, "token" | "moderator"> | undefined {
    try {
      const kept = JSON.parse(storage.get(keyOf(account)) ?? "null");
      return typeof kept?.token === "string" ? kept : undefined;
    } catch {
      return undefined;
    }
  }

  async function open(account: Address): Promise<string> {
    const { host, origin } = site();
    const message = createSiweMessage({
      domain: host,
      address: account,
      statement: STATEMENT,
      uri: origin,
      version: "1",
      chainId,
      nonce: generateSiweNonce(),
      issuedAt: new Date(),
    });
    const signature = await inTime(signMessage(account, message));
    const { token, moderator } = await server.signIn(message, signature);
    storage.set(keyOf(account), JSON.stringify({ token, moderator }));
    return token;
  }

  function signIn(account: Address): Promise<string> {
    const key = keyOf(account);
    let answer = asked.get(key);
    if (!answer) {
      answer = open(account)
        .catch((e) => {
          throw new NotSignedIn(e);
        })
        .finally(() => asked.delete(key));
      asked.set(key, answer);
    }
    return answer;
  }

  return {
    /**
     * Does something that needs a token. Without one that still counts, the wallet is asked to sign in first, and
     * `onAsk` is told of it, with what will come of it.
     */
    async act<T>(
      account: Address,
      what: (token: string) => Promise<T>,
      onAsk: (answer: Promise<unknown>) => void
    ): Promise<T> {
      const known = find(account);
      if (known) {
        try {
          return await what(known.token);
        } catch (e) {
          if (!(e instanceof ApiError && e.code === "signed_out")) throw e;
          // Somebody else may have been here first, and signed in again.
          if (find(account)?.token === known.token) storage.remove(keyOf(account));
        }
      }
      let token = find(account)?.token;
      if (!token) {
        const answer = signIn(account);
        onAsk(answer);
        token = await answer;
      }
      return what(token);
    },

    isModerator: (account: Address): boolean => find(account)?.moderator === true,

    /** Signs out, on the server too: there the token would live for the rest of its 30 days. */
    end(account: Address): void {
      const known = find(account);
      storage.remove(keyOf(account));
      if (known) server.signOut(known.token).catch(() => {});
    },
  };
}

const keyOf = (account: Address) => `arkenia:session:${account.toLowerCase()}`;

function inTime<T>(answer: Promise<T>): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const silence = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("the wallet did not answer")), WALLET_ANSWERS_WITHIN_MS);
  });
  return Promise.race([answer, silence]).finally(() => clearTimeout(timer));
}
