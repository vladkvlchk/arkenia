"use client";

import { forwardRef, useState } from "react";
import { Button } from "@/shared/ui";
import { Picture } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { coverUrl, type CoverImage } from "@/lib/details";
import { useCoverFile } from "@/features/details/use-cover-file";
import { StepCard } from "./step-card";

interface CoverStepProps {
  cover: CoverImage | undefined;
  onCoverChange: (cover: CoverImage | undefined) => void;
  onBack: () => void;
  onNext: () => void;
}

export const CoverStep = forwardRef<HTMLHeadingElement, CoverStepProps>(
  ({ cover, onCoverChange, onBack, onNext }, ref) => {
    const { choose, browse, input } = useCoverFile(onCoverChange);
    const [isOver, setOver] = useState(false);
    const action = "shrink-0 text-ink transition-colors duration-150 hover:text-ink-subtle";

    return (
      <StepCard
        ref={ref}
        number={2}
        title="Add a cover"
        text="Shown at the top of the campaign card and page. A wide 3:1 image works best."
        back={{ label: "Basics", onClick: onBack }}
        next={
          <Button variant="secondary" onClick={onNext}>
            Next: Review
          </Button>
        }
        // The whole sheet takes the file: a browser that is given one beside it opens it instead of this page.
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          void choose(e.dataTransfer.files[0]);
        }}
      >
        <div className={cn("relative rounded-lg", isOver && "ring-[1.5px] ring-ink [&_*]:pointer-events-none")}>
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverUrl(cover)}
              alt="Cover preview"
              className="h-[200px] w-full rounded-lg bg-surface-2 object-cover grayscale"
            />
          ) : (
            <button
              type="button"
              onClick={browse}
              aria-label="Upload cover"
              aria-describedby="cover-hint"
              className="group flex h-[200px] w-full flex-col items-center justify-center rounded-lg bg-surface-2 px-4 text-center"
            >
              <Picture className="text-ink-subtle transition-colors duration-150 group-hover:text-ink" />
              <span className="mt-[5px] text-sm text-ink">Upload cover</span>
              <span id="cover-hint" className="mt-[5px] text-xs text-ink-subtle">
                Drag an image here or browse. PNG, JPG or WebP, up to 5 MB.
              </span>
            </button>
          )}
          {input}
        </div>
        <div className="mb-14 mt-[33px] flex items-center gap-5 text-xs text-ink-subtle">
          {cover ? (
            <>
              <span className="min-w-0 flex-1 truncate">{cover.fileName}</span>
              <button type="button" className={action} onClick={() => onCoverChange(undefined)}>
                Remove
              </button>
              <button type="button" className={action} onClick={browse}>
                Replace
              </button>
            </>
          ) : (
            "You can skip this and add a cover later from the campaign page."
          )}
        </div>
      </StepCard>
    );
  }
);
CoverStep.displayName = "CoverStep";
