"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Card } from "@/shared/ui";
import { ChevronRight, Cross } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { IS_TESTNET } from "@/shared/config";
import { useApiAccountPositions } from "@/lib/hooks/api";
import { TestUsdcDialog, useTestUsdc } from "@/features/test-usdc/test-usdc";

const KEY = "arkenia:testnet-checklist";

/** The way from no wallet to a first deposit. It is there until that is made, or until somebody closes it. */
export function TestnetChecklist() {
  const path = usePathname();
  // Only the browser knows, so there is nothing to show before it has been asked.
  const [isOver, setOver] = useState(true);
  useEffect(() => setOver(isStored()), []);

  if (!IS_TESTNET || isOver || path === "/") return null;
  return (
    <Checklist
      onOver={() => {
        store();
        setOver(true);
      }}
    />
  );
}

function Checklist({ onOver }: { onOver: () => void }) {
  const { status, address, tokenBalance, connect } = useWallet();
  const positions = useApiAccountPositions(address);
  const testUsdc = useTestUsdc();

  const hasDeposited = Boolean(positions.data?.positions.length);
  useEffect(() => {
    if (hasDeposited) onOver();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasDeposited]);

  // Whoever has done it all would see it come and go on every visit.
  const isKnown = status !== "connecting" && (!address || (tokenBalance !== undefined && !positions.isLoading));
  if (!isKnown || hasDeposited) return null;

  const steps: ItemProps[] = [
    { label: "Connect wallet", action: "Connect", isDone: Boolean(address), onClick: connect },
    { label: "Get test USDC", action: "Get", isDone: Boolean(tokenBalance), onClick: testUsdc.tx.open },
    { label: "Make your first deposit", action: "Browse", isDone: false, href: "/campaigns" },
  ];

  return (
    <>
      {/* On the left: notices come on the right, and so do the forms of a campaign. */}
      <Card
        role="complementary"
        aria-label="Get started on testnet"
        className="fixed bottom-4 left-4 z-30 w-[360px] max-w-[calc(100vw-2rem)] animate-fade-in p-5 shadow-card"
      >
        <div className="flex items-center justify-between">
          <p className="text-base leading-[25px] text-ink">Get started on testnet</p>
          <button
            type="button"
            aria-label="Close"
            onClick={onOver}
            className="-mr-2.5 grid h-9 w-9 place-items-center rounded-md text-ink-subtle transition-colors duration-150 hover:text-ink"
          >
            <Cross className="h-[15px] w-[15px]" />
          </button>
        </div>
        <div aria-hidden className="mt-2.5 grid grid-cols-3 gap-1.5">
          {steps.map(({ label, isDone }) => (
            <span key={label} className={cn("h-1 rounded-full", isDone ? "bg-accent" : "bg-line")} />
          ))}
        </div>
        <ol className="mt-4 space-y-3.5">
          {steps.map((step) => (
            <Item key={step.label} {...step} />
          ))}
        </ol>
      </Card>
      <TestUsdcDialog {...testUsdc} />
    </>
  );
}

interface ItemProps {
  label: string;
  action: string;
  isDone: boolean;
  href?: string;
  onClick?: () => void;
}

function Item({ label, action, isDone, href, onClick }: ItemProps) {
  const text = (
    <>
      {action}
      <ChevronRight className="h-3.5 w-3.5" />
    </>
  );
  const className = "-my-2 ml-auto inline-flex items-center gap-1.5 py-2 text-ink transition-colors duration-150 hover:text-ink-subtle";

  return (
    <li className="flex items-center gap-3 text-sm">
      <span aria-hidden className={cn("h-3 w-3 rounded-full", isDone ? "bg-accent" : "border-[1.5px] border-ink-faint")} />
      <span className={isDone ? "text-ink-faint" : "text-ink"}>{label}</span>
      {isDone ? (
        <span className="sr-only">(done)</span>
      ) : href ? (
        <Link href={href} className={className}>
          {text}
        </Link>
      ) : (
        <button type="button" onClick={onClick} className={className}>
          {text}
        </button>
      )}
    </li>
  );
}

function isStored(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** A browser that keeps nothing shows it again on the next visit. */
function store() {
  try {
    localStorage.setItem(KEY, "over");
  } catch {}
}
