"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/cn";
import { Check, Copy } from "./icons";

/** Copies on a click, and says so for a moment. */
export function useCopy(text: string) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  useEffect(() => () => clearTimeout(timer.current), []);

  function copy() {
    navigator.clipboard?.writeText(text).then(
      () => {
        setCopied(true);
        clearTimeout(timer.current);
        timer.current = setTimeout(() => setCopied(false), 1400);
      },
      () => {}
    );
  }

  return { copied, copy };
}

interface CopyButtonProps {
  text: string;
  /** What is copied, for a screen reader: "Copy address 0x…". */
  label: string;
  className?: string;
}

export function CopyButton({ text, label, className }: CopyButtonProps) {
  const { copied, copy } = useCopy(text);
  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : label}
      className={cn("rounded-sm p-1 text-ink-subtle transition-colors duration-150 hover:text-ink", className)}
    >
      <Icon />
    </button>
  );
}
