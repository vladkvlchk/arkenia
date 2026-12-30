"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { ConnectWallet, Container, LogoMark } from "@/shared/ui";

const LINKS = [
  { label: "Campaigns", href: "/campaigns" },
  { label: "How it works", href: "/#how-it-works" },
  { label: "Create campaign", href: "/create" },
];

export function SiteHeader() {
  const wallet = useWallet();
  const path = usePathname();

  // The landing opens with a bridge instead. It has its own buttons for these pages, and nothing that needs a wallet.
  if (path === "/") return null;

  return (
    <header className="sticky top-0 z-40 bg-bg">
      <Container className="flex h-16 items-center">
        <Link href="/" aria-label="Arkenia" className="px-2 py-1.5 text-ink">
          <LogoMark />
        </Link>
        {/* A phone has no room for these. The footer has them all, and so has the landing. */}
        <nav aria-label="Main" className="ml-12 flex gap-7 max-md:hidden">
          {LINKS.map(({ label, href }) => (
            <Link
              key={href}
              href={href}
              aria-current={path === href ? "page" : undefined}
              className={cn(
                "text-[13px] leading-5 transition-colors duration-150 hover:text-ink",
                path === href ? "text-ink" : "text-ink-muted"
              )}
            >
              {label}
            </Link>
          ))}
        </nav>
        <ConnectWallet wallet={wallet} className="ml-auto" />
      </Container>
    </header>
  );
}
