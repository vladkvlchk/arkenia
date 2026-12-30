import { cn } from "@/shared/lib/cn";

interface StatProps extends React.HTMLAttributes<HTMLDivElement> {
  label: string;
  /** Preformatted value. */
  value: React.ReactNode;
}

/** A row of figures at the top of a page. They wrap where there is no room for all. */
export function Stats({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-wrap gap-x-9 gap-y-4", className)} {...props} />;
}

export function Stat({ label, value, className, ...props }: StatProps) {
  return (
    <div className={cn("min-w-0", className)} {...props}>
      <div className="whitespace-nowrap text-xs leading-[15.6px] text-ink-subtle">{label}</div>
      <div className="mt-1.5 whitespace-nowrap text-lead text-ink">{value}</div>
    </div>
  );
}
