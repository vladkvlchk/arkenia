"use client";

import { forwardRef } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Button } from "@/shared/ui";
import { ArrowUpRight } from "@/shared/ui/icons";
import { useCopy } from "@/shared/ui/copy-button";
import { useWallet } from "@/shared/lib/mock-wallet";
import { explorerTxUrl } from "@/shared/config";
import { stopColour } from "@/shared/lib/stop-colour";
import { DetailsStatus } from "@/features/details/details-status";
import type { NewCampaign } from "./use-creation";

/** What a creator sees when the network has their campaign. */
export const Created = forwardRef<HTMLHeadingElement, { campaign: NewCampaign }>(({ campaign }, ref) => {
  const { address, name, txHash } = campaign;
  const router = useRouter();
  const wallet = useWallet();
  const path = `/campaign/${address}`;
  const { copied, copy } = useCopy(`${window.location.origin}${path}`);

  return (
    <div className="flex flex-col items-center pt-[42px] text-center">
      <CardWithCheck />
      <h1 ref={ref} tabIndex={-1} className="mt-[7px] text-section text-ink focus:outline-none">
        Your campaign is live
      </h1>
      <p className="mt-2 max-w-[450px] text-pretty text-base leading-[25px] text-ink-muted [overflow-wrap:anywhere]">
        {name} is on-chain and open for deposits. Share the link so investors can find it.
      </p>
      <div className="mt-6 flex gap-3">
        <Button asChild>
          <Link href={path}>View campaign</Link>
        </Button>
        <Button variant="secondary" onClick={copy} className="min-w-[88px]">
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <Button asChild variant="text" size="xs" className="mt-[21px] text-xs">
        <a href={explorerTxUrl(txHash)} target="_blank" rel="noreferrer">
          View transaction
          <ArrowUpRight />
        </a>
      </Button>

      {/* The name and the cover are still to be signed for, and until then only their creator sees them. */}
      <div className="w-full max-w-[660px] text-left">
        <DetailsStatus
          campaign={{ address, creator: { address: wallet.address ?? address } }}
          isCreator
          isUnnamed={false}
          onEdit={() => router.push(path)}
        />
      </div>
    </div>
  );
});
Created.displayName = "Created";

/** The card of a campaign on a tile, with a tick. */
function CardWithCheck() {
  return (
    <svg aria-hidden width="72" height="73" viewBox="0 0 72 73" fill="none" className="ml-2 overflow-visible">
      <defs>
        <linearGradient id="tile" x2="0" y2="1">
          <stop style={stopColour("surface")} />
          <stop offset="1" style={stopColour("surface-2")} />
        </linearGradient>
        <linearGradient id="tile-cover" x2="0" y2="1">
          <stop style={stopColour("sky")} />
          <stop offset="1" style={stopColour("field")} />
        </linearGradient>
        <linearGradient id="tile-check" x2="0" y2="1">
          <stop style={stopColour("accent-hover")} />
          <stop offset="1" style={stopColour("accent")} />
        </linearGradient>
        <clipPath id="tile-card">
          <rect x="9.4" y="9.4" width="45.6" height="42.8" rx="4.5" />
        </clipPath>
      </defs>
      <g className="drop-shadow-[0_4px_6px_hsl(var(--shadow-color)/0.1)]">
        <rect width="64.5" height="64.5" rx="16" fill="url(#tile)" />
        <rect x="0.6" y="0.6" width="63.3" height="63.3" rx="15.4" strokeWidth="1.2" className="stroke-surface dark:stroke-line" />
      </g>
      <g clipPath="url(#tile-card)" className="drop-shadow-[0_0.5px_0.5px_hsl(var(--shadow-color)/0.18)]">
        <path d="M9 9h46v44H9z" className="fill-surface dark:fill-bg" />
        <path fill="url(#tile-cover)" d="M9 9h46v19.4H9z" />
        <rect x="13.4" y="13.5" width="14.8" height="5.6" rx="2.8" className="fill-surface" />
        <rect x="13.4" y="32.4" width="24.1" height="4.1" rx="2" className="fill-ink-faint" />
        <rect x="13.4" y="39" width="35" height="2.6" rx="1.3" className="fill-line" />
        <rect x="13.4" y="44.6" width="18.7" height="2.6" rx="1.3" className="fill-line" />
      </g>
      <g className="drop-shadow-[0_2px_3px_hsl(var(--shadow-color)/0.16)]">
        <circle cx="54.9" cy="55.3" r="16.8" className="fill-surface" />
        <circle cx="54.9" cy="55.3" r="14.7" fill="url(#tile-check)" />
      </g>
      <path
        d="m48.7 55.8 4.3 4.3 8.4-9"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="stroke-accent-on"
      />
    </svg>
  );
}
