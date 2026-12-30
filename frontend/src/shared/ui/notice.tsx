import { cn } from "@/shared/lib/cn";
import { Info, type Icon } from "./icons";

interface NoticeProps {
  title: string;
  icon?: Icon;
  /** "warning" is for what cannot be taken back. */
  tone?: "neutral" | "warning";
  /** "lg" on a page, "md" in a window. */
  size?: "md" | "lg";
  className?: string;
  children?: React.ReactNode;
}

/** Something to know before going on. */
export function Notice({ title, icon: Icon = Info, tone = "neutral", size = "md", className, children }: NoticeProps) {
  const large = size === "lg";
  return (
    <div
      className={cn(
        "flex rounded-lg",
        large ? "gap-3 p-5" : "gap-2.5 px-4 py-3.5",
        tone === "warning" ? "bg-warning-soft text-warning" : "bg-surface-2 text-ink",
        className
      )}
    >
      <Icon className="mt-0.5" />
      <div className="min-w-0">
        <p className={large ? "text-[15px] leading-6" : "text-sm"}>{title}</p>
        {children && (
          <div className={cn(large ? "text-[13px] leading-[21px]" : "mt-1 text-xs", tone === "neutral" && "text-ink-subtle")}>
            {children}
          </div>
        )}
      </div>
    </div>
  );
}
