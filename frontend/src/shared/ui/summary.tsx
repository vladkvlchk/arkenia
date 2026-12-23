import { cn } from "@/shared/lib/cn";

/** What is about to be done, one fact in a line. */
export function Summary({ className, ...props }: React.HTMLAttributes<HTMLDListElement>) {
  return <dl className={cn("space-y-3", className)} {...props} />;
}

interface SummaryRowProps {
  label: string;
  /** The one that matters most is set large. */
  large?: boolean;
  children: React.ReactNode;
}

export function SummaryRow({ label, large, children }: SummaryRowProps) {
  return (
    <div className="flex items-center justify-between gap-4">
      <dt className="shrink-0 text-sm text-ink-subtle">{label}</dt>
      <dd className={cn("min-w-0 text-right text-ink [overflow-wrap:anywhere]", large ? "text-lead" : "text-base leading-[25px]")}>
        {children}
      </dd>
    </div>
  );
}
