import Link from "next/link";
import { Button, LogoMark } from "@/shared/ui";
import { stopColour } from "@/shared/lib/stop-colour";
import { useIsCreationPaused } from "@/lib/hooks/campaign";

/** In place of the list. `onClear` is there when something was searched for. */
export function NoCampaigns({ onClear }: { onClear?: () => void }) {
  const isPaused = useIsCreationPaused();

  return (
    <div className="flex flex-col items-center rounded-xl border border-line bg-surface px-6 py-14 text-center sm:py-20">
      <Folder />
      <h2 className="mt-[30px] text-section text-ink">{onClear ? "No campaigns found" : "No campaigns yet"}</h2>
      <p className="mt-1 max-w-[400px] text-pretty text-base leading-[25px] text-ink-subtle">
        {onClear
          ? `Nothing matches what you are looking for. Try a different search${isPaused ? "." : " or start a campaign yourself."}`
          : `Campaigns appear here once somebody opens a pool. ${isPaused ? "New ones are paused right now." : "You can be the first."}`}
      </p>
      <div className="mt-7 flex flex-wrap justify-center gap-3">
        {!isPaused && (
          <Button asChild>
            <Link href="/create">Create a campaign</Link>
          </Button>
        )}
        {onClear && (
          <Button variant="secondary" onClick={onClear}>
            Clear search
          </Button>
        )}
      </div>
    </div>
  );
}

const FOLDER_BACK =
  "M0 10A10 10 0 0 1 10 0h42.5a12 12 0 0 1 9.8 5.1l4.4 6.4H150a10 10 0 0 1 10 10V137a10 10 0 0 1-10 10H10a10 10 0 0 1-10-10z";

/** A folder with one empty sheet in it. Light falls on it from above. */
function Folder() {
  return (
    <div
      aria-hidden
      className="relative h-[148px] w-40 text-left text-field-ink drop-shadow-[0_8px_10px_hsl(var(--shadow-color)/0.1)]"
    >
      <svg width="160" height="148" viewBox="0 0 160 148" className="absolute inset-0">
        <defs>
          <linearGradient id="folder-light" x2="0" y2="1">
            <stop style={stopColour("tint-light")} stopOpacity="0.3" />
            <stop offset="0.35" style={stopColour("tint-light")} stopOpacity="0" />
            <stop offset="0.35" style={stopColour("tint-dark")} stopOpacity="0" />
            <stop offset="1" style={stopColour("tint-dark")} stopOpacity="0.3" />
          </linearGradient>
          <filter id="folder-blur" x="-20%" y="-20%" width="140%" height="140%">
            <feGaussianBlur stdDeviation="3" />
          </filter>
          <clipPath id="folder-front">
            <rect y="28" width="160" height="119" rx="10" />
          </clipPath>
        </defs>
        <path d={FOLDER_BACK} className="fill-field" />
        <path d={FOLDER_BACK} className="fill-tint-dark/30" />
        <rect x="14" y="18" width="132" height="60" rx="5" className="fill-field-ink" />
        <g clipPath="url(#folder-front)">
          <rect y="28" width="160" height="119" className="fill-field" />
          <rect y="28" width="160" height="119" fill="url(#folder-light)" />
          <rect x="14" y="20" width="132" height="98" filter="url(#folder-blur)" className="fill-field-ink/10" />
        </g>
        <rect x="0.5" y="28.5" width="159" height="118" rx="9.5" className="fill-none stroke-field-ink/45" />
        <g className="fill-field-ink/45">
          <rect x="14" y="92" width="80" height="5" rx="2.5" />
          <rect x="14" y="103" width="58" height="5" rx="2.5" />
        </g>
      </svg>
      <span className="absolute left-3.5 top-[72px] text-xs font-semibold">0 results</span>
      <span className="absolute left-3.5 top-[122px] flex items-center gap-1.5 text-xs font-semibold">
        <LogoMark className="h-3 w-[12.4px]" />
        Arkenia
      </span>
    </div>
  );
}
