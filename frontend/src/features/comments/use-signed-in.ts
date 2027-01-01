"use client";

import { useCallback } from "react";
import { useToast } from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { NotSignedIn, sessions } from "@/lib/session";
import { failureToast } from "@/lib/tx/failure";

const NOTICE = "sign-in";

/**
 * Does something as the connected account. The wallet has to sign in first, once in 30 days. Gives undefined when
 * nothing was done: there is no wallet, or its owner did not sign in, and knows it.
 */
export function useSignedIn() {
  const { address, connect } = useWallet();
  const { toast } = useToast();

  return useCallback(
    async function act<T>(what: (token: string) => Promise<T>): Promise<T | undefined> {
      if (!address) {
        connect();
        return undefined;
      }
      try {
        return await sessions.act(address, what, (answer) => {
          toast({
            id: NOTICE,
            title: "Sign in with your wallet",
            description: "Sign the message that it shows. You do this once in 30 days, and it costs nothing.",
            intent: "pending",
          });
          answer.then(
            () => toast({ id: NOTICE, title: "You are signed in", intent: "success" }),
            (e: NotSignedIn) => toast({ id: NOTICE, ...failureToast("Sign-in", e.cause, true) })
          );
        });
      } catch (e) {
        if (e instanceof NotSignedIn) return undefined;
        throw e;
      }
    },
    [address, connect, toast]
  );
}
