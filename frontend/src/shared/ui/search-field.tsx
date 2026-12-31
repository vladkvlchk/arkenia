"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/shared/lib/cn";
import { Cross, Search } from "./icons";

interface SearchFieldProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Global key that focuses the field (skipped while typing elsewhere). */
  hotkey?: string;
  className?: string;
  "aria-label"?: string;
}

/**
 * Index search line. Escape clears the query (then blurs); the optional hotkey
 * focuses it from anywhere on the page.
 */
export function SearchField({
  value,
  onChange,
  placeholder,
  hotkey,
  className,
  "aria-label": ariaLabel,
}: SearchFieldProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!hotkey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== hotkey || e.metaKey || e.ctrlKey || e.altKey) return;
      const t = e.target as HTMLElement;
      if (t instanceof HTMLInputElement || t instanceof HTMLTextAreaElement || t.isContentEditable)
        return;
      e.preventDefault();
      inputRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hotkey]);

  return (
    <div
      className={cn(
        "flex h-11 items-center gap-2 rounded-md bg-surface px-3 sm:h-[37px]",
        "ring-inset ring-accent transition-shadow duration-150 focus-within:ring-[1.5px]",
        className
      )}
    >
      <Search className="text-ink-subtle" />
      <input
        ref={inputRef}
        type="text"
        role="searchbox"
        aria-label={ariaLabel ?? placeholder ?? "Search"}
        aria-keyshortcuts={hotkey}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== "Escape") return;
          if (value) onChange("");
          else e.currentTarget.blur();
        }}
        placeholder={placeholder}
        autoComplete="off"
        spellCheck={false}
        // Smaller than 16px and a phone zooms the page in as soon as the field is touched.
        className="h-full w-full min-w-0 bg-transparent text-base text-ink placeholder:text-ink-faint focus:outline-none sm:text-meta"
      />
      {value && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            onChange("");
            inputRef.current?.focus();
          }}
          className="-mr-1 shrink-0 p-1 text-ink-subtle transition-colors duration-150 hover:text-ink"
        >
          <Cross className="h-3 w-3" />
        </button>
      )}
    </div>
  );
}
