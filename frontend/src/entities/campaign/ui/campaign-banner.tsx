"use client";

import { useState } from "react";
import { cn } from "@/shared/lib/cn";
import { CoverPhoto } from "./cover-photo";
import { fieldOf } from "./field";

interface CampaignBannerProps {
  name: string;
  coverUrl?: string;
  className?: string;
}

/**
 * Frontispiece banner. With a cover: the image, in the paints of the site. Without
 * one — or when the cover fails to load — an honest placeholder: a ruled field and
 * a large initial (no stock imagery, no generated art). Expects a `group` ancestor
 * for the hover life.
 */
export function CampaignBanner({ name, coverUrl, className }: CampaignBannerProps) {
  // Track the URL that failed so a later coverUrl change re-attempts the image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  if (coverUrl && failedSrc !== coverUrl) {
    return (
      <div className={cn("grain relative isolate overflow-hidden bg-surface-2 [--grain-share:.55]", className)}>
        <CoverPhoto
          src={coverUrl}
          onError={() => setFailedSrc(coverUrl)}
          className="absolute inset-0 transition-transform duration-500 ease-out group-hover:scale-[1.02]"
        />
      </div>
    );
  }

  const initial = (name.trim()[0] ?? "·").toUpperCase();

  return (
    <div aria-hidden className={cn("grain relative isolate overflow-hidden [--grain-share:.5]", fieldOf(name), className)}>
      <div
        className="absolute inset-0"
        style={{
          backgroundImage:
            "repeating-linear-gradient(to bottom, hsl(var(--field-ink) / 0.2) 0 1px, transparent 1px 9px)",
        }}
      />
      <span className="absolute -bottom-[0.22em] left-5 select-none font-serif text-[112px] leading-none text-field-ink transition-transform duration-500 ease-out group-hover:translate-x-1.5">
        {initial}
      </span>
    </div>
  );
}
