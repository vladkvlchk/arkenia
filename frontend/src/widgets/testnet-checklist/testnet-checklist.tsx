"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Button, Card } from "@/shared/ui";
import { ChevronRight, Cross } from "@/shared/ui/icons";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { cn } from "@/shared/lib/cn";
import { useWallet } from "@/shared/lib/mock-wallet";
import { IS_TESTNET } from "@/shared/config";
import { useApiAccountPositions } from "@/lib/hooks/api";
import { TestUsdcDialog, useTestUsdc } from "@/features/test-usdc/test-usdc";

const KEY = "arkenia:testnet-checklist";
const TITLE = "Get started on testnet";

/**
 * The way from no wallet to a first deposit. It is there until that is made, or until somebody closes it.
 * It belongs in the row of the header: a card over the page has no free place on a phone, where it would lie on the
 * form, so there it is one button that opens the same steps.
 */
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
  const [isOpen, setOpen] = useState(false);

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

  const done = steps.filter((step) => step.isDone).length;
  const list = <Steps steps={steps} onChoose={() => setOpen(false)} onClose={onOver} />;

  return (
    <>
      {/* In another network the button that switches it needs all of the row, and nothing here works before that. */}
      {status !== "wrong-network" && (
        <Popover open={isOpen} onOpenChange={setOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="plain"
              size="sm"
              aria-label={`${TITLE}: ${done} of ${steps.length} steps done`}
              className="h-8 gap-2 px-2.5 sm:hidden"
            >
              Get started
              <span className="text-ink-subtle">
                {done}/{steps.length}
              </span>
            </Button>
          </PopoverTrigger>
          <PopoverContent aria-label={TITLE} className="sm:hidden">
            {list}
          </PopoverContent>
        </Popover>
      )}
      {/* On the left: notices come on the right, and so do the forms of a campaign. */}
      <Card
        role="complementary"
        aria-label={TITLE}
        className="fixed bottom-4 left-4 w-[360px] animate-fade-in p-5 shadow-card max-sm:hidden"
      >
        {list}
      </Card>
      <TestUsdcDialog {...testUsdc} />
    </>
  );
}

interface StepsProps {
  steps: ItemProps[];
  /** Something else opens now: a window, a page, the wallet. */
  onChoose: () => void;
  onClose: () => void;
}

function Steps({ steps, onChoose, onClose }: StepsProps) {
  return (
    <>
      <div className="flex items-center justify-between">
        <p className="text-base leading-[25px] text-ink">{TITLE}</p>
        <button
          type="button"
          aria-label="Close"
          onClick={onClose}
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
        {steps.map(({ onClick, ...step }) => (
          <Item
            key={step.label}
            {...step}
            onClick={() => {
              onChoose();
              onClick?.();
            }}
          />
        ))}
      </ol>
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
        <Link href={href} onClick={onClick} className={className}>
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
