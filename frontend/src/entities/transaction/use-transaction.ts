"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { usePublicClient } from "wagmi";
import type { Hash } from "viem";
import { useToast, type ToastOptions } from "@/shared/ui";
import { useWallet } from "@/shared/lib/mock-wallet";
import { confirmTransaction } from "@/lib/tx/confirm";
import { explain, toToast, type Explanation } from "@/lib/tx/failure";

/** One request to the wallet. What a person starts may take several, and each has a button of its own. */
export interface Step {
  /** Where the label alone would not tell two steps apart. */
  id?: string;
  /** On the button: "Approve USDC". */
  label: string;
  /** Beside it in the list of steps, for steps that each move an amount of their own: "22.50 USDC". */
  amount?: string;
  /** Under it in the list, where that amount is not the one that was typed. */
  note?: string;
  /** What it is, as in "Deposit failed". */
  noun: string;
  /** What it is about, for a notice: "500 USDC to Aurora Compute". */
  about?: string;
  /** What is true once it is done. Only the last of several steps says it. */
  result?: string;
  /**
   * Asks the wallet. No hash means that it was a signature, and there is nothing to wait for. If there is after all,
   * `wait` says what it is, in place of "Confirm in your wallet".
   */
  send: (wait: (text: string) => void) => Promise<Hash | void>;
  /** Waits for the network, where a receipt alone does not tell whether it is done. */
  confirm?: (hash: Hash) => Promise<Hash>;
  /** Free, and it moves no money. */
  signature?: boolean;
  /**
   * What to say when no answer comes, for what can safely be sent once more. Anything else is not offered again then:
   * nobody knows whether it went through.
   */
  unanswered?: string;
  /** Lets a contract take the token. The person may allow less in their wallet than they were asked for. */
  approval?: boolean;
  onDone?: () => void;
}

export type Stage =
  | { name: "review" }
  | { name: "wallet"; step: Step }
  | { name: "signed"; step: Step; text: string }
  | { name: "pending"; step: Step; txHash: Hash }
  | { name: "done"; result: string; txHash?: Hash }
  | { name: "failed"; step: Step; failure: Explanation };

export type Transaction = ReturnType<typeof useTransaction>;

export const idOf = ({ id, label }: Step) => id ?? label;

/** Behind one address of the network there are many machines, and some of them are a few blocks late. */
const LATE_MS = 4_000;

/**
 * What a person signs, from the review to the outcome, for a TransactionDialog to show.
 *
 * Closing the window stops nothing: the wallet still has the request, and the network the transaction. The
 * outcome then arrives as a notice, on whatever page the person is by that time.
 */
export function useTransaction() {
  const client = usePublicClient();
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const wallet = useWallet();
  const id = useId();
  const [isOpen, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>({ name: "review" });
  /** Those since the window was opened. */
  const [done, setDone] = useState<Step[]>([]);

  /** Whether the window is there to tell the outcome. A ref, like the next two: it is asked after a wait. */
  const seen = useRef(false);
  /** Whether there still is a window that can be opened. */
  const isHere = useRef(false);
  /** The same that the window shows now, for a notice. */
  const news = useRef<ToastOptions>();
  /** For a button of a notice. That may be pressed much later, when something else is under way. */
  const reopen = useRef(open);
  useEffect(() => void (reopen.current = open));

  useEffect(() => {
    isHere.current = true;
    return () => {
      // A window may stand in something that is gone together with what is done, like the last order of a list.
      if (seen.current && news.current) toast(news.current);
      seen.current = isHere.current = false;
    };
  }, [toast]);

  function show(next: Stage, notice?: ToastOptions) {
    setStage(next);
    news.current = notice;
  }

  // Whatever is under way is shown as it is. To ask again is how money moves twice.
  const isUnderWay = stage.name === "wallet" || stage.name === "signed" || stage.name === "pending";

  function open() {
    if (wallet.status === "disconnected") return wallet.connect();
    if (!isUnderWay) {
      show({ name: "review" });
      setDone([]);
    }
    setOpen(true);
    seen.current = true;
  }

  /** Straight to the wallet: the page itself has shown what is about to happen, and this is all of it. */
  function start(step: Step) {
    open();
    if (!isUnderWay) void run(step, true);
  }

  function close() {
    setOpen(false);
    seen.current = false;
    if ((stage.name === "signed" || stage.name === "pending") && news.current) toast(news.current);
  }

  /** Back, with nothing done. An approval may have been for too little, so what the chain says of it counts again. */
  function review() {
    show({ name: "review" });
    setDone((prev) => prev.filter((step) => !step.approval));
  }

  /** On a notice, unless the page with the window is gone. */
  const again = (label: string) => (isHere.current ? { label, onClick: () => reopen.current() } : undefined);

  async function run(step: Step, isFromPage = false) {
    const about = { id, description: step.about };
    function wait(stage: Stage) {
      const notice: ToastOptions = { ...about, title: `${step.noun} pending`, intent: "pending" };
      show(stage, notice);
      if (!seen.current) toast(notice);
    }
    show({ name: "wallet", step });
    try {
      let txHash = (await step.send((text) => wait({ name: "signed", step, text }))) ?? undefined;
      if (txHash) {
        wait({ name: "pending", step, txHash });
        txHash = await (step.confirm?.(txHash) ?? confirmTransaction(client, txHash, wallet.address));
        // The chain knows at once; the next poll would take up to ten seconds to show it.
        void queryClient.invalidateQueries();
        setTimeout(() => void queryClient.invalidateQueries(), LATE_MS);
      }
      step.onDone?.();
      setDone((prev) => [...prev, step]);
      const notice: ToastOptions = { ...about, title: `${step.noun} confirmed`, intent: "success", txHash };
      if (step.result) show({ name: "done", result: step.result, txHash }, notice);
      else show({ name: "review" });
      // There may be more to do, and the window that would say so is closed.
      if (!seen.current) toast({ ...notice, action: isFromPage || step.result ? undefined : again("Continue") });
    } catch (error) {
      const found = explain(error);
      const failure = found.outcome === "unknown" && step.unanswered ? { ...found, text: step.unanswered } : found;
      const notice: ToastOptions = { id, ...toToast(step.noun, failure) };
      if (failure.outcome === "stopped") {
        review();
        toast(notice);
      } else {
        show({ name: "failed", step, failure }, notice);
        // What starts on the page starts there again: the window has no review to lead back to.
        const canRetry = (failure.outcome === "failed" || step.unanswered !== undefined) && !isFromPage;
        if (!seen.current) toast({ ...notice, action: canRetry ? again("Retry") : undefined });
      }
    }
  }

  return { isOpen, open, start, close, stage, done, run: (step: Step) => run(step), review };
}
