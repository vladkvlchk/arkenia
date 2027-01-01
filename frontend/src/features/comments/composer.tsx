"use client";

import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Button, CopyDetails } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { useDraft } from "@/shared/lib/use-draft";
import { explainHarmless, type Explanation } from "@/lib/tx/failure";
import { EmojiPicker } from "./emoji-picker";

/** The most that the server takes. */
const MAX = 500;
/** From here on it says how much there is already. */
const COUNT_FROM = 400;

interface ComposerProps {
  /** Under what name the words are kept until they are sent. */
  draft: string;
  placeholder: string;
  /** What the button does: "Post". */
  action: string;
  /** False when it was not sent, for a reason that the person knows: there is no wallet, or it did not sign. */
  onSend: (text: string) => Promise<boolean>;
  /** For a field that was opened to say one thing. */
  onCancel?: () => void;
  className?: string;
}

/** A field that grows with what is typed in it. */
export function Composer({ draft, placeholder, action, onSend, onCancel, className }: ComposerProps) {
  const { address, status } = useWallet();
  const field = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useDraft(draft);
  const [isSending, setIsSending] = useState(false);
  const [problem, setProblem] = useState<Explanation>();

  const length = text.trim().length;
  const isReady = length > 0 && length <= MAX;

  async function send() {
    if (!isReady || isSending) return;
    setProblem(undefined);
    setIsSending(true);
    try {
      if (await onSend(text)) setText("");
    } catch (error) {
      setProblem(explainHarmless(error));
    } finally {
      setIsSending(false);
    }
  }

  function insert(emoji: string) {
    const { selectionStart: from, selectionEnd: to } = field.current!;
    // The cursor can only be put behind it once it is there.
    flushSync(() => setText(text.slice(0, from) + emoji + text.slice(to)));
    field.current!.setSelectionRange(from + emoji.length, from + emoji.length);
  }

  return (
    <form
      className={className}
      onSubmit={(e) => {
        e.preventDefault();
        void send();
      }}
    >
      <div className="flex flex-wrap items-end justify-end gap-x-3 gap-y-1 rounded-md bg-surface px-3 py-2 ring-inset ring-accent transition-shadow duration-150 has-[textarea:focus]:ring-[1.5px]">
        <div
          // A field does not grow with its text. The same text below it does, and holds the place open.
          data-text={`${text} `}
          className={cn(
            "grid max-h-60 min-w-44 flex-1 grid-rows-[minmax(0,1fr)] text-base leading-[22px] text-ink sm:text-sm sm:leading-[22px]",
            "after:invisible after:overflow-hidden after:whitespace-pre-wrap after:py-1.5 after:content-[attr(data-text)]",
            "after:[grid-area:1/1] after:[overflow-wrap:anywhere]"
          )}
        >
          <textarea
            ref={field}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void send();
              if (e.key === "Escape" && !text) onCancel?.();
            }}
            readOnly={isSending}
            autoFocus={!!onCancel}
            rows={1}
            dir="auto"
            placeholder={placeholder}
            aria-label={placeholder}
            aria-invalid={length > MAX || undefined}
            className="block min-w-0 resize-none bg-transparent py-1.5 [grid-area:1/1] placeholder:text-ink-faint focus:outline-none"
          />
        </div>
        <div className="flex h-[34px] items-center gap-3">
          <span className="flex max-sm:hidden">
            <EmojiPicker onPick={insert} onPicked={() => field.current?.focus()} />
          </span>
          {onCancel && (
            <Button variant="text" className="px-0" onClick={onCancel}>
              Cancel
            </Button>
          )}
          <Button
            type="submit"
            // The design has it in light grey for as long as there is nothing to send.
            variant={isReady ? "primary" : "secondary"}
            disabled={!isReady}
            loading={isSending || (isReady && status === "connecting")}
          >
            {isReady && !address ? "Connect wallet" : action}
          </Button>
        </div>
      </div>
      {(problem || length >= COUNT_FROM) && (
        <div className="mt-2 flex justify-between gap-4 text-xs">
          <p role="alert" className="text-danger">
            {problem?.text} {problem?.details && <CopyDetails text={problem.details} />}
          </p>
          {length >= COUNT_FROM && (
            <p className={cn("shrink-0", length > MAX ? "text-danger" : "text-ink-subtle")}>
              {length} of {MAX}
            </p>
          )}
        </div>
      )}
    </form>
  );
}
