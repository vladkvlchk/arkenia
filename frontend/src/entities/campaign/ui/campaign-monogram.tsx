"use client";

import { useState } from "react";
import { cn } from "@/shared/lib/cn";

interface CampaignMonogramProps {
  name: string;
  coverUrl?: string;
  /** "sm" for a row of a table, "lg" for the head of a page. */
  size?: "sm" | "lg";
  className?: string;
}

const SIZES = {
  sm: "h-8 w-8 rounded-md text-xs",
  lg: "h-14 w-14 rounded-lg text-large sm:h-[77px] sm:w-[77px]",
} as const;

/**
 * The cover of a campaign as a small square. Deterministic initials stand in for it until there is
 * one, or when it fails to load (broken/missing URL). No stock imagery, no generated art: an honest placeholder.
 */
export function CampaignMonogram({ name, coverUrl, size = "sm", className }: CampaignMonogramProps) {
  // Track the URL that failed so a later coverUrl change re-attempts the image.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);

  // Trim first: a name that arrives padded splits into a leading empty string,
  // which would consume one of the two initial slots and silently drop a letter.
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase();

  if (coverUrl && failedSrc !== coverUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={coverUrl}
        alt=""
        onError={() => setFailedSrc(coverUrl)}
        className={cn("shrink-0 object-cover grayscale", SIZES[size], className)}
      />
    );
  }

  return (
    <div
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center bg-line text-ink-subtle", SIZES[size], className)}
    >
      {initials}
    </div>
  );
}
