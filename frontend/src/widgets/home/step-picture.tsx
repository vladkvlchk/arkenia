import { cn } from "@/shared/lib/cn";
import { Check } from "@/shared/ui/icons";
import { MARK } from "./money-marks";

const ROW = "flex items-center rounded-lg bg-surface-2 px-3.5";

function Stroke({ className }: { className?: string }) {
  return <span className={cn("block h-1.5 rounded-full", className)} />;
}

/** One line of a history: what happened, where the money is now, and how much of it. */
function Entry({ mark, className }: { mark: string; className?: string }) {
  return (
    <div className={cn(ROW, "h-9", className)}>
      <Stroke className="w-[72px] bg-ink" />
      <span className={cn("ml-auto mr-1.5 h-1.5 w-1.5 rounded-full", mark)} />
      <Stroke className="w-11 bg-ink-faint" />
    </div>
  );
}

/** The app at the moment each step of "How it works" is done, reduced to its outlines. */
const SCREENS = [
  <>
    <div className={cn(ROW, "h-[46px]")}>
      <Stroke className="w-24 bg-ink" />
    </div>
    <span className="mx-auto grid h-9 w-9 place-items-center rounded-full bg-accent text-accent-on">
      <Check strokeWidth={2} />
    </span>
  </>,
  <>
    <div className={cn(ROW, "h-[46px] gap-1")}>
      <Stroke className={cn("flex-[93]", MARK.waiting)} />
      <Stroke className={cn("flex-[57]", MARK.working)} />
    </div>
    <Entry mark={MARK.working} />
  </>,
  <>
    <div className={cn(ROW, "h-[46px] flex-col items-stretch justify-center gap-1.5 [&>*]:h-1")}>
      <Stroke className={cn("w-full", MARK.returned)} />
      <Stroke className={cn("w-3/5", MARK.returned)} />
      <Stroke className={cn("w-1/3", MARK.returned)} />
    </div>
    <Entry mark={MARK.returned} />
  </>,
  <>
    <div className={cn(ROW, "h-[46px]")}>
      <Stroke className="w-24 bg-ink" />
      <span className={cn("ml-auto h-1.5 w-1.5 rounded-full", MARK.returned)} />
    </div>
    <div className="grid grid-cols-2 gap-1">
      <span className="h-9 rounded-lg bg-accent" />
      <span className="h-9 rounded-lg border border-line-strong" />
    </div>
  </>,
];

export function StepPicture({ step, className }: { step: number; className?: string }) {
  return (
    <div
      aria-hidden
      className={cn(
        "w-full max-w-[320px] overflow-hidden rounded-2xl border border-line-strong bg-surface shadow-[0_16px_32px_hsl(var(--shadow-color)/0.06)]",
        className
      )}
    >
      <div className="flex h-7 items-center gap-1 border-b border-line-strong px-[13px]">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-1.5 w-1.5 rounded-full bg-ink-faint" />
        ))}
      </div>
      <div className="flex flex-col gap-[22px] px-[13px] pb-2.5 pt-[13px]">
        <div className="grid grid-cols-3 gap-1">
          {[0, 1, 2].map((i) => (
            <span key={i} className={cn("h-[22px] rounded-lg", i === Math.min(step, 2) ? "bg-accent" : "bg-surface-2")} />
          ))}
        </div>
        {SCREENS[step]}
      </div>
    </div>
  );
}
