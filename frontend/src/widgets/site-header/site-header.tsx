"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { ConnectWallet, Container, LogoMark } from "@/shared/ui";
import { TestnetChecklist } from "../testnet-checklist/testnet-checklist";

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
    <>
      <header className="grain sticky top-0 z-40 bg-paint-wash [--grain-share:.45]">
        <Container className="relative z-10 flex h-16 items-center">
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
          <div className="ml-auto flex items-center gap-2">
            <TestnetChecklist />
            <ConnectWallet wallet={wallet} />
          </div>
        </Container>
      </header>
      {/* The sky goes on under the header, and ends where the page begins. */}
      <div aria-hidden className="relative">
        <div className="grain absolute inset-x-0 top-0 -z-10 h-[230px] bg-paint-wash [--grain-share:.45] [mask-image:linear-gradient(#000,transparent)]" />
      </div>
    </>
  );
}
