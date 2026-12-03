"use client";

import { useRef } from "react";
import { ImagePlus, X } from "lucide-react";
import { useToast } from "@/shared/ui";
import { COVER_TYPES, CoverRefused, coverUrl, readCover, type CoverChange } from "@/lib/details";

interface CoverPickerProps {
  value: CoverChange;
  onChange: (cover: CoverChange) => void;
  /** The cover that "keep" keeps. */
  current?: string;
}

/** Choose, replace or remove a cover image. A file is read and checked as soon as it is chosen. */
export function CoverPicker({ value, onChange, current }: CoverPickerProps) {
  const { toast } = useToast();
  const input = useRef<HTMLInputElement>(null);
  const shown = value.kind === "set" ? coverUrl(value) : value.kind === "keep" ? current : undefined;

  async function choose(file: File | undefined) {
    if (!file) return;
    try {
      onChange(await readCover(file));
    } catch (e) {
      toast({
        title: e instanceof CoverRefused ? e.title : "The image could not be read",
        description: e instanceof CoverRefused ? e.message : "Please pick another one.",
        intent: "danger",
      });
    }
  }

  return (
    <>
      {shown ? (
        <div className="relative overflow-hidden rounded-md border border-line">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={shown} alt="Cover preview" className="aspect-[3/1] w-full object-cover" />
          <button
            type="button"
            aria-label="Remove cover image"
            onClick={() => onChange({ kind: "none" })}
            className="absolute right-2 top-2 rounded-md border border-line bg-surface/95 p-1.5 text-ink-muted transition-colors duration-150 hover:text-ink"
          >
            <X className="h-3.5 w-3.5" aria-hidden />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="flex aspect-[3/1] w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-line-strong text-ink-subtle transition-colors duration-150 hover:border-ink-faint hover:text-ink-muted"
        >
          <ImagePlus className="h-5 w-5" aria-hidden />
          <span className="text-[13px]">Upload cover</span>
        </button>
      )}
      <input
        ref={input}
        type="file"
        aria-label="Cover image file"
        accept={COVER_TYPES}
        className="sr-only"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = ""; // so that the same file can be chosen again
        }}
      />
    </>
  );
}
