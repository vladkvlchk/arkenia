"use client";

import { inputClasses } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { coverUrl, type CoverChange } from "@/lib/details";
import { useCoverFile } from "./use-cover-file";

interface CoverFieldProps {
  value: CoverChange;
  onChange: (cover: CoverChange) => void;
  /** The cover that "keep" keeps. */
  current?: string;
}

/** A cover as one line of a form: what it is now, and the way to another one. */
export function CoverField({ value, onChange, current }: CoverFieldProps) {
  const { input, browse } = useCoverFile(onChange);
  const shown = value.kind === "set" ? coverUrl(value) : value.kind === "keep" ? current : undefined;
  const name = value.kind === "set" ? (value.fileName ?? "New cover") : "Current cover";
  const action = "shrink-0 text-sm text-ink-subtle transition-colors duration-150 hover:text-ink";

  return (
    <div className={cn(inputClasses, "relative flex h-12 items-center gap-4")}>
      {shown ? (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="Cover preview" className="h-6 w-6 shrink-0 object-cover grayscale" />
          <span className="min-w-0 flex-1 truncate">{name}</span>
          <button type="button" aria-label="Remove cover image" className={action} onClick={() => onChange({ kind: "none" })}>
            Remove
          </button>
        </>
      ) : (
        <span className="min-w-0 flex-1 truncate text-ink-faint">No cover</span>
      )}
      <button type="button" className={action} onClick={browse}>
        {shown ? "Replace" : "Upload"}
      </button>
      {input}
    </div>
  );
}
