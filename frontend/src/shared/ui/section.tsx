import { cn } from "@/shared/lib/cn";

interface SectionProps extends Omit<React.HTMLAttributes<HTMLElement>, "title"> {
  title: string;
  /** At the end of the line with the title: what changes the content below. */
  end?: React.ReactNode;
}

/** A titled part of a page. */
export function Section({ title, end, className, children, ...props }: SectionProps) {
  return (
    <section className={cn("min-w-0", className)} {...props}>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <h2 className="text-heading text-ink">{title}</h2>
        {end && <div className="flex flex-wrap gap-3">{end}</div>}
      </div>
      {children}
    </section>
  );
}
