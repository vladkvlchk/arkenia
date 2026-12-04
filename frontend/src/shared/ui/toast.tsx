"use client";

import { createContext, useCallback, useContext, useState } from "react";
import * as ToastPrimitive from "@radix-ui/react-toast";
import { AlertTriangle, CheckCircle2, Info, X } from "lucide-react";
import { cn } from "@/shared/lib/cn";
import { explorerTxUrl } from "@/shared/config";

type ToastIntent = "default" | "success" | "danger" | "info";

export interface ToastOptions {
  title: string;
  description?: string;
  intent?: ToastIntent;
  /** Adds "View transaction", the honest receipt. */
  txHash?: string;
  /** Where the problem can be put right. */
  link?: { label: string; href: string };
  /** A report for developers. It can be copied, and is never shown. */
  details?: string;
}

interface ToastItem extends ToastOptions {
  id: number;
  open: boolean;
}

const ToastContext = createContext<{ toast: (opts: ToastOptions) => void } | null>(null);

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast must be used within ToastProvider");
  return ctx;
}

const intentIcon: Record<ToastIntent, React.ReactNode> = {
  default: null,
  success: <CheckCircle2 className="h-4 w-4 text-success" aria-hidden />,
  danger: <AlertTriangle className="h-4 w-4 text-danger" aria-hidden />,
  info: <Info className="h-4 w-4 text-info" aria-hidden />,
};

/** What has to be read, or acted upon, stays longer. Hovering stops the clock. */
const DURATION_MS: Record<ToastIntent, number> = { default: 4_000, success: 6_000, info: 10_000, danger: 10_000 };

/** A closed notice stays for as long as it takes to fade (animate-toast-out). */
const EXIT_MS = 160;

let nextId = 1;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const toast = useCallback((opts: ToastOptions) => {
    const id = nextId++;
    // The same thing twice is one notice that comes again, not a pile of them.
    const isNews = (t: ToastItem) => t.title !== opts.title || t.description !== opts.description;
    setToasts((prev) => [...prev.filter(isNews).slice(-4), { ...opts, id, open: true }]);
  }, []);

  function close(id: number) {
    setToasts((prev) => prev.map((t) => (t.id === id ? { ...t, open: false } : t)));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), EXIT_MS);
  }

  return (
    <ToastContext.Provider value={{ toast }}>
      <ToastPrimitive.Provider swipeDirection="right">
        {children}
        {toasts.map(({ id, open, intent = "default", ...t }) => (
          <ToastPrimitive.Root
            key={id}
            open={open}
            onOpenChange={(o) => !o && close(id)}
            duration={DURATION_MS[intent]}
            className={cn(
              "pointer-events-auto relative flex gap-3 rounded-lg border border-line bg-surface py-3.5 pl-4 pr-11",
              "data-[state=open]:animate-toast-in data-[state=closed]:animate-toast-out",
              "data-[swipe=move]:translate-x-[var(--radix-toast-swipe-move-x)]",
              "data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-transform data-[swipe=cancel]:duration-200",
              "data-[swipe=end]:data-[state=closed]:animate-toast-swipe-out"
            )}
          >
            {intentIcon[intent] && <span className="mt-0.5 shrink-0">{intentIcon[intent]}</span>}
            <div className="min-w-0">
              <ToastPrimitive.Title className="text-sm font-medium text-ink">{t.title}</ToastPrimitive.Title>
              {t.description && (
                <ToastPrimitive.Description className="mt-0.5 line-clamp-4 text-pretty text-[13px] leading-5 text-ink-muted [overflow-wrap:anywhere]">
                  {t.description}
                </ToastPrimitive.Description>
              )}
              {(t.link || t.txHash || t.details) && (
                <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
                  {t.link && <ActionLink href={t.link.href}>{t.link.label}</ActionLink>}
                  {t.txHash && <ActionLink href={explorerTxUrl(t.txHash)}>View transaction</ActionLink>}
                  {t.details && <CopyDetails text={t.details} />}
                </div>
              )}
            </div>
            <ToastPrimitive.Close
              aria-label="Dismiss"
              className="absolute right-2 top-2 rounded-sm p-2 text-ink-faint transition-colors duration-150 hover:text-ink"
            >
              <X className="h-3.5 w-3.5" aria-hidden />
            </ToastPrimitive.Close>
          </ToastPrimitive.Root>
        ))}
        <ToastPrimitive.Viewport className="fixed bottom-4 right-4 z-[60] flex w-[360px] max-w-[calc(100vw-2rem)] flex-col gap-2 outline-none" />
      </ToastPrimitive.Provider>
    </ToastContext.Provider>
  );
}

const ACTION =
  "text-[13px] font-medium leading-5 text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-ink";

function ActionLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className={ACTION}>
      {children}
    </a>
  );
}

function CopyDetails({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      className={ACTION}
      onClick={() => navigator.clipboard?.writeText(text).then(() => setCopied(true), () => {})}
    >
      {copied ? "Copied" : "Copy details"}
    </button>
  );
}
