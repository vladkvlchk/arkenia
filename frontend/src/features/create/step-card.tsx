import { forwardRef } from "react";
import { Button } from "@/shared/ui";
import { ArrowLeft } from "@/shared/ui/icons";
import { cn } from "@/shared/lib/cn";

const STEPS = 3;

interface StepCardProps extends Omit<React.HTMLAttributes<HTMLDivElement>, "title"> {
  /** From 1. */
  number: number;
  title: string;
  text: string;
  /** The step before this one, and the way to it. */
  back?: { label: string; onClick: () => void };
  /** The button that leads on. */
  next: React.ReactNode;
}

/** One step of several, on a sheet. The ref is its title, where the focus goes when the step is reached. */
export const StepCard = forwardRef<HTMLHeadingElement, StepCardProps>(
  ({ number, title, text, back, next, className, children, ...props }, ref) => (
    <div className={cn("min-w-0 rounded-xl border border-line bg-surface p-5 sm:p-[39px]", className)} {...props}>
      <p className="text-meta text-ink-subtle">
        Step {number} of {STEPS}
      </p>
      <div aria-hidden className="mt-[7px] flex gap-2">
        {Array.from({ length: STEPS }, (_, i) => (
          <span key={i} className={cn("h-1 flex-1 rounded-full", i < number ? "bg-accent" : "bg-line")} />
        ))}
      </div>
      <h1 ref={ref} tabIndex={-1} className="mt-[33px] scroll-mt-32 text-section text-ink focus:outline-none">
        {title}
      </h1>
      <p className="mt-1.5 text-pretty text-base leading-[25px] text-ink-muted">{text}</p>

      <div className="mt-8">{children}</div>

      <div className="mt-8 flex items-center justify-between gap-4">
        {back && (
          <Button variant="text" className="px-0" onClick={back.onClick}>
            <ArrowLeft />
            {back.label}
          </Button>
        )}
        <div className="ml-auto">{next}</div>
      </div>
    </div>
  )
);
StepCard.displayName = "StepCard";
