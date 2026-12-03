"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWallet } from "@/shared/lib/mock-wallet";
import { ConnectWallet, Container, NetworkPill } from "@/shared/ui";
import { Masthead } from "./masthead";

export function SiteHeader() {
  const wallet = useWallet();

  // The landing is a page of a magazine, and a magazine has its name there instead of a toolbar.
  if (usePathname() === "/") {
    return (
      <header>
        <Container className="pt-6 sm:pt-10">
          <Masthead className="block w-full text-ink" />
        </Container>
      </header>
    );
  }

  return (
    <header className="sticky top-0 z-40 border-b border-line bg-bg">
      {/* Wraps only where a phone has to show the warning about a wrong network as well. */}
      <div className="mx-auto flex min-h-14 max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
        <Link href="/" className="flex shrink-0 items-baseline gap-2">
          <span className="font-serif text-[21px] leading-none tracking-tight text-ink">Arkenia</span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <NetworkPill optional />
          <ConnectWallet wallet={wallet} />
        </div>
      </div>
    </header>
  );
}
