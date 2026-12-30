"use client";

import { createContext, useCallback, useContext, useState } from "react";
import * as ToastPrimitive from "@radix-ui/react-toast";
import { cn } from "@/shared/lib/cn";
import { explorerTxUrl } from "@/shared/config";
import { Button } from "./button";
import { useCopy } from "./copy-button";
import { ArrowUpRight, CheckCircle, Cross, CrossCircle, Info, Spinner, Warning, type Icon } from "./icons";

type ToastIntent = "default" | "pending" | "success" | "info" | "danger";

export interface ToastOptions {
  /** A later notice with the same id takes the place of this one: "pending" becomes "confirmed". */
  id?: string;
  title: string;
  description?: string;
  intent?: ToastIntent;
  /** Adds a link to the transaction, the honest receipt. */
  txHash?: string;
  /** Where the problem can be put right. */
  link?: { label: string; href: string };
  /** What to do about it here. It closes the notice. */
  action?: { label: string; onClick: () => void };
  /** A report for developers. It can be copied, and is never shown. */
  details?: string;
}

interface ToastItem extends ToastOptions {
  key: number;
  open: boolean;
}

const ToastContext = createContext<{ toast: (opts: ToastOptions) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

const ICONS: Record<ToastIntent, { Icon: Icon; className: string }> = {
  default: { Icon: Info, className: "text-ink-subtle" },
  pending: { Icon: Spinner, className: "text-ink" },
  success: { Icon: CheckCircle, className: "text-success" },
  info: { Icon: Warning, className: "text-warning" },
  danger: { Icon: CrossCircle, className: "text-danger" },
};

/** What has to be read, or acted upon, stays longer. What is not over yet stays until it is. Hovering stops the clock. */
const DURATION_MS: Record<ToastIntent, number> = {
  default: 4_000,
  pending: Infinity,
  success: 6_000,
  info: 10_000,
  danger: 10_000,
};

/** A closed notice stays for as long as it takes to fade (animate-toast-out). */
const EXIT_MS = 160;

let nextKey = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((opts: ToastOptions) => {
    const item = { ...opts, key: nextKey++, open: true };
    // The same thing twice is one notice that comes again, not a pile of them.
    const isNews = (t: ToastItem) =>
      opts.id !== undefined ? t.id !== opts.id : t.title !== opts.title || t.description !== opts.description;
    setToasts((prev) => [...prev.filter(isNews).slice(-4), item]);
  }, []);

  function close(key: number) {
    setToasts((prev) => prev.map((t) => (t.key === key ? { ...t, open: false } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.key !== key)), EXIT_MS);
  }

  return (
    <ToastContext.Provider value={{ toast }}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}
        {toasts.map(({ key, open, intent = "default", ...t }) => {
          const { Icon, className } = ICONS[intent];
          return (
            <ToastPrimitive.Root
              key={key}
              open={open}
              onOpenChange={(o) => !o && close(key)}
              duration={DURATION_MS[intent]}
              className={cn(
                "pointer-events-auto relative flex items-center gap-3 rounded-xl border border-line bg-surface py-3.5 pl-4 pr-3 shadow-card",
                "data-[state=open]:animate-toast-in data-[state=closed]:animate-toast-out",
                "data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)]",
                "data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-transform data-[swipe=cancel]:duration-200",
                "data-[swipe=end]:data-[state=closed]:animate-toast-swipe-out"
              )}
            >
              <Icon className={className} />
              <div className="min-w-0 flex-1">
                <ToastPrimitive.Title className="text-base leading-6 text-ink">{t.title}</ToastPrimitive.Title>
                {t.description && (
                  <ToastPrimitive.Description className="line-clamp-4 text-pretty text-xs text-ink-subtle [overflow-wrap:anywhere]">
                    {t.description}
                  </ToastPrimitive.Description>
                )}
                {(t.link || t.details) && (
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink">
                    {t.link && (
                      <a href={t.link.href} target="_blank" rel="noreferrer" className={UNDERLINED}>
                        {t.link.label}
                      </a>
                    )}
                    {t.details && <CopyDetails text={t.details} />}
                  </div>
                )}
              </div>
              {t.txHash && (
                <a
                  href={explorerTxUrl(t.txHash)}
                  target="_blank"
                  rel="noreferrer"
                  aria-label="View transaction"
                  className="inline-flex shrink-0 items-center gap-1 text-sm text-ink transition-colors duration-150 hover:text-ink-subtle"
                >
                  View
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </a>
              )}
              {t.action && (
                <ToastPrimitive.Action asChild altText={t.action.label}>
                  <Button size="sm" onClick={t.action.onClick}>
                    {t.action.label}
                  </Button>
                </ToastPrimitive.Action>
              )}
              <ToastPrimitive.Close
                aria-label="Dismiss"
                className="-ml-1 shrink-0 rounded-sm p-1 text-ink-subtle transition-colors duration-150 hover:text-ink"
              >
                <Cross className="h-3.5 w-3.5" />
              </ToastPrimitive.Close>
            </ToastPrimitive.Root>
          );
        })}
        <ToastPrimitive.Viewport className="fixed bottom-4 right-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

const UNDERLINED =
  "underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-ink";

export function CopyDetails({ text, className }: { text: string; className?: string }) {
  const { copied, copy } = useCopy(text);
  return (
    <button type="button" className={cn(UNDERLINED, className)} onClick={copy}>
      {copied ? "Copied" : "Copy details"}
    </button>
  );
}
