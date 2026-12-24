import { cn } from "@/shared/lib/cn";
import type { Icon } from "./icons";

interface EmptyStateProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  icon?: Icon;
  title: string;
  /** Honest explanation of why it's empty and what fills it. No hype. */
  description?: React.ReactNode;
  action?: React.ReactNode;
}

/** A sheet in place of content that is not there. */
export function EmptyState({ icon: Icon, title, description, action, className, ...props }: EmptyStateProps) {
  return (
    <div
      className={cn(
        "flex flex-col items-center rounded-xl border border-line bg-surface px-6 py-12 text-center",
        className
      )}
      {...props}
    >
      {Icon && <Icon className="mb-5 text-ink" />}
      <h2 className="text-heading text-ink">{title}</h2>
      {description && <p className="mt-4 max-w-[330px] text-pretty text-sm text-ink-subtle">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
