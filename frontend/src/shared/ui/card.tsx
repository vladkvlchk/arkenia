import { cn } from "@/shared/lib/cn";

/** A white sheet on the grey page. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl bg-surface", className)} {...props} />;
}
