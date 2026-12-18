"use client";

import Link from "next/link";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { ConnectWallet, LogoMark } from "@/shared/ui";
import { HomeContainer } from "./home-container";

const LINK = "text-[13px] leading-5 text-ink-muted transition-colors duration-150 hover:text-ink";

export function HomeHeader() {
  const wallet = useWallet();

  return (
    <header className="sticky top-0 z-40 bg-bg">
      <HomeContainer className="flex h-16 items-center">
        <Link href="/" aria-label="Arkenia" className="px-2 py-1.5 text-ink">
          <LogoMark />
        </Link>
        {/* A phone has no room for these. The same three places are on the page itself. */}
        <nav aria-label="Main" className="ml-12 flex gap-7 max-md:hidden">
          <Link href="/campaigns" className={LINK}>
            Campaigns
          </Link>
          <a href="#how-it-works" className={LINK}>
            How it works
          </a>
          <Link href="/create" className={LINK}>
            Create campaign
          </Link>
        </nav>
        <ConnectWallet
          wallet={wallet}
          className={cn(
            "ml-auto",
            // Everything but a connected wallet is a single button, and this is how the landing sets it.
            wallet.status !== "connected" && "text-sm font-normal tracking-[-0.02em] sm:h-[30px] sm:px-[11px]"
          )}
        />
      </HomeContainer>
    </header>
  );
}
