"use client";

import { useRef } from "react";
import { useToast } from "@/shared/ui";
import { COVER_TYPES, CoverRefused, readCover, type CoverImage } from "@/lib/details";

/**
 * Asks for an image. The file is read and checked at once, so that a bad one can still be changed.
 * `input` belongs somewhere on the page, and is not seen there.
 */
export function useCoverFile(onChoose: (cover: CoverImage) => void) {
  const { toast } = useToast();
  const ref = useRef<HTMLInputElement>(null);
  const last = useRef<File>();

  async function choose(file: File | undefined) {
    if (!file) return;
    last.current = file;
    try {
      const cover = await readCover(file);
      // A large photo takes a moment, and a small one that was chosen after it is ready sooner.
      if (last.current === file) onChoose(cover);
    } catch (e) {
      toast({
        title: e instanceof CoverRefused ? e.title : "The image could not be read",
        description: e instanceof CoverRefused ? e.message : "Please pick another one.",
        intent: "danger",
      });
    }
  }

  return {
    choose,
    browse: () => ref.current?.click(),
    input: (
      <input
        ref={ref}
        type="file"
        aria-label="Cover image file"
        accept={COVER_TYPES}
        tabIndex={-1} // the button that opens it is what the keyboard finds
        className="sr-only"
        onChange={(e) => {
          void choose(e.target.files?.[0]);
          e.target.value = ""; // so that the same file can be chosen again
        }}
      />
    ),
  };
}
