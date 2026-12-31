import { cn } from "@/shared/lib/cn";

/** A sheet on the page, lighter than it is. */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("rounded-xl bg-surface", className)} {...props} />;
}
