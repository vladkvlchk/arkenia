"use client";

import { Button, CopyDetails, Dialog, DialogClose, DialogContent, DialogTitle } from "@/shared/ui";
import {
  ArrowUpRight,
  Check,
  CheckCircle,
  CrossCircle,
  Key,
  Spinner,
  Warning,
  type Icon,
} from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { CHAIN_NAME, explorerTxUrl } from "@/shared/config";
import { idOf, type Step, type Transaction } from "./use-transaction";

interface TransactionDialogProps {
  tx: Transaction;
  title: string;
  /** What is left to do, in this order. */
  steps: Step[];
  /** Nothing can be signed before it: an amount is missing, or too large. */
  disabled?: boolean;
  /** The way back. "Cancel" would be unclear where something is being cancelled. Null: the cross is enough. */
  back?: string | null;
  /** What to know before the button is pressed. It stands right above. */
  notice?: React.ReactNode;
  /** What is about to happen. Left out where the page itself has said it: the window then begins with the wallet. */
  children?: React.ReactNode;
}

/** Everything a person signs is shown here first, and what became of it after. */
export function TransactionDialog({ tx, title, steps, disabled, back, notice, children }: TransactionDialogProps) {
  const wallet = useWallet();
  const { stage } = tx;
  const left = steps.filter((s) => !tx.done.some((d) => idOf(d) === idOf(s)));
  const wrongNetwork = stage.name === "review" && wallet.status === "wrong-network";
  const isOpen = tx.isOpen && (stage.name !== "review" || children !== undefined);

  return (
    <Dialog open={isOpen} onOpenChange={(open) => (open ? tx.open() : tx.close())}>
      <DialogContent
        title={stage.name === "review" && !wrongNetwork ? title : undefined}
        // The second click of a double click lands beside the window, which has just become smaller.
        onPointerDownOutside={(e) => stage.name === "wallet" && e.preventDefault()}
        aria-live="polite"
      >
        {wrongNetwork ? (
          <SwitchNetwork onSwitch={wallet.switchNetwork} />
        ) : stage.name === "review" ? (
          <>
            {children}
            <Steps done={tx.done} left={left} />
            {notice}
            <Buttons>
              <Button size="xl" disabled={disabled} onClick={() => tx.run(left[0])}>
                <span className="min-w-0 truncate leading-[1.4]">{left[0]?.label}</span>
              </Button>
              {back !== null && (
                <DialogClose asChild>
                  {back ? (
                    <Button variant="outline" size="xl">
                      {back}
                    </Button>
                  ) : (
                    <Button variant="text" size="xs">
                      Cancel
                    </Button>
                  )}
                </DialogClose>
              )}
            </Buttons>
          </>
        ) : stage.name === "wallet" ? (
          <Outcome
            icon={Key}
            title="Confirm in your wallet"
            text="Open your wallet and approve the request. Nothing moves until you do."
            dots
          >
            <DialogClose asChild>
              <Button variant="text" size="xs">
                Cancel
              </Button>
            </DialogClose>
          </Outcome>
        ) : stage.name === "signed" ? (
          <Outcome icon={Spinner} title={`${stage.step.noun} signed`} text={stage.text} />
        ) : stage.name === "pending" ? (
          <Outcome
            icon={Spinner}
            title="Transaction pending"
            text="It usually takes a few seconds. You can close this window, the transaction will continue."
          >
            <Receipt txHash={stage.txHash} />
          </Outcome>
        ) : stage.name === "done" ? (
          <Outcome icon={CheckCircle} iconClass="text-success" title="Done" text={stage.result}>
            <DialogClose asChild>
              <Button size="xl">Close</Button>
            </DialogClose>
            {stage.txHash && <Receipt txHash={stage.txHash} />}
          </Outcome>
        ) : (
          <Failure tx={tx} stage={stage} />
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Only where there are several: one step is its own button. */
function Steps({ done, left }: { done: Step[]; left: Step[] }) {
  if (done.length + left.length < 2) return null;
  return (
    <ol className="space-y-3.5 border-t border-line pt-5">
      {[...done, ...left].map((step, i) => {
        const isDone = i < done.length;
        const isNext = i === done.length;
        return (
          <li
            key={idOf(step)}
            aria-current={isNext ? "step" : undefined}
            className={cn("flex items-center gap-3 text-sm", isNext ? "text-ink" : "text-ink-subtle")}
          >
            {isDone ? (
              <Check className="h-3 w-3" />
            ) : (
              <span
                aria-hidden
                className={cn("h-3 w-3 shrink-0 rounded-full", isNext ? "bg-accent" : "border-[1.5px] border-ink-faint")}
              />
            )}
            <span className="min-w-0">
              <span className="block truncate">
                {i + 1}. {step.label}
              </span>
              {step.note && <span className="block text-xs text-ink-subtle">{step.note}</span>}
            </span>
            {step.amount && <span className="ml-auto shrink-0">{step.amount}</span>}
            {isDone && <span className="sr-only">(done)</span>}
          </li>
        );
      })}
    </ol>
  );
}

function Failure({ tx, stage: { step, failure } }: { tx: Transaction; stage: Extract<Transaction["stage"], { name: "failed" }> }) {
  const failed = failure.outcome === "failed";
  const canRetry = failed || step.unanswered !== undefined;
  return (
    <Outcome
      icon={failed ? CrossCircle : Warning}
      iconClass={failed ? "text-danger" : "text-warning"}
      title={!failed ? "Not confirmed yet" : step.signature ? `${step.noun} failed` : "Transaction failed"}
      text={failure.text}
    >
      {failure.link && (
        <Button asChild variant="outline" size="xl">
          <a href={failure.link.href} target="_blank" rel="noreferrer">
            {failure.link.label}
            <ArrowUpRight className="h-3.5 w-3.5" />
          </a>
        </Button>
      )}
      {/* Where nobody knows whether it went through, it is offered once more only if that does no harm. */}
      {canRetry && (
        <Button size="xl" onClick={tx.review}>
          Try again
        </Button>
      )}
      <DialogClose asChild>
        <Button size="xl" variant={canRetry ? "outline" : "primary"}>
          Close
        </Button>
      </DialogClose>
      {failure.txHash && <Receipt txHash={failure.txHash} />}
      {failure.details && <CopyDetails text={failure.details} className="mx-auto text-xs text-ink-subtle" />}
    </Outcome>
  );
}

interface OutcomeProps {
  icon: Icon;
  iconClass?: string;
  title: string;
  text: string;
  /** Something is being waited for. */
  dots?: boolean;
  children?: React.ReactNode;
}

function Outcome({ icon: Icon, iconClass, title, text, dots, children }: OutcomeProps) {
  return (
    <div className="flex flex-col items-center pt-10 text-center">
      <Icon className={iconClass} />
      <DialogTitle className="mt-[21px]">{title}</DialogTitle>
      {dots && <Dots className="mt-5" />}
      <p className="mb-[25px] mt-5 max-w-[340px] text-pretty text-sm leading-[19px] text-ink-subtle">{text}</p>
      {children && <Buttons className="w-full">{children}</Buttons>}
    </div>
  );
}

function Buttons({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn("flex flex-col items-stretch gap-3", className)}>{children}</div>;
}

function Dots({ className }: { className?: string }) {
  return (
    <span aria-hidden className={cn("flex gap-2", className)}>
      {[0, 1, 2].map((i) => (
        <span
          key={i}
          style={{ animationDelay: `${i * 200}ms` }}
          className="h-2 w-2 animate-waiting rounded-full bg-accent"
        />
      ))}
    </span>
  );
}

function Receipt({ txHash }: { txHash: string }) {
  return (
    <Button asChild variant="text" size="xs">
      <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer">
        View on BaseScan
        <ArrowUpRight className="h-3.5 w-3.5" />
      </a>
    </Button>
  );
}

/** Inside of a dialog, in place of what cannot be done on another network. */
function SwitchNetwork({ onSwitch }: { onSwitch: () => void }) {
  return (
    <>
      <div>
        <DialogTitle className="pr-10">Switch to {CHAIN_NAME}</DialogTitle>
        <p className="mt-5 max-w-[390px] text-sm leading-[19px] text-ink-subtle">
          Your wallet is on another network. Arkenia works on {CHAIN_NAME}, so switch to continue.
        </p>
      </div>
      <Button size="xl" onClick={onSwitch}>
        Switch network
      </Button>
    </>
  );
}
