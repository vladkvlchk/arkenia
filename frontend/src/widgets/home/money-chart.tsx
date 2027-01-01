"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/shared/lib/cn";
import { fmtNum } from "@/shared/lib/format";
import { TOKEN_SYMBOL } from "@/shared/config";
import { CHART, DOTS, WAITING, WORKING } from "./money-dots";
import { MARK } from "./money-marks";

/** What one dot stands for. The figures beside the chart are counted from the dots, so they always agree. */
const PER_DOT = 500;

/** The places money can be in. There is a step for each: the one at which money first gets there. */
const PLACES = [
  { label: "Pool", bullet: MARK.waiting, dot: "fill-pool stroke-pool" },
  { label: "At work", bullet: MARK.working, dot: "fill-work stroke-work" },
  { label: "Returned", bullet: MARK.returned, dot: "fill-returned stroke-work" },
];

/** The ring of a dot that is back. The others have it too, in their own colour, so a dot keeps its size on the way. */
const LINE = 1.5;

const LAST_STEP = PLACES.length - 1;
const PAUSE_MS = 1900;

/** The place of a dot at a step, as an index in PLACES. */
function placeOf(dot: number, step: number) {
  if (step === 0 || dot < WAITING) return 0;
  return step === 1 || dot < WAITING + WORKING ? 1 : 2;
}

function amountsAt(step: number) {
  const amounts = PLACES.map(() => 0);
  DOTS.forEach((_, dot) => (amounts[placeOf(dot, step)] += PER_DOT));
  return amounts;
}

/**
 * Where a pool's money is: all of it waits, then a part goes to work, then some of that comes back.
 * Plays once when it comes into view and stays on the last step. The strokes below show any step again.
 */
export function MoneyChart({ className }: { className?: string }) {
  const [step, setStep] = useState(0);
  const [playing, setPlaying] = useState(false);
  const chart = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setStep(LAST_STEP);
      return;
    }
    const seen = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        setPlaying(true);
        seen.disconnect();
      },
      { threshold: 0.5 }
    );
    if (chart.current) seen.observe(chart.current);
    return () => seen.disconnect();
  }, []);

  useEffect(() => {
    if (!playing || step === LAST_STEP) return;
    const timer = setTimeout(() => setStep(step + 1), PAUSE_MS);
    return () => clearTimeout(timer);
  }, [playing, step]);

  function show(next: number) {
    setPlaying(false);
    setStep(next);
  }

  const amounts = amountsAt(step);

  return (
    <div ref={chart} className={className}>
      <div className="text-[13px] leading-5 sm:flex sm:gap-x-5">
        {/* Without it they look like the totals of the site. */}
        <p className="text-ink-subtle max-sm:mb-2">Example:</p>
        <dl className="flex justify-between gap-x-3 sm:grid sm:grid-cols-[116px_138px_auto] sm:gap-x-0">
          {PLACES.map(({ label, bullet }, i) => (
            <div key={label} className="sm:flex sm:items-center">
              <dt
                className={cn(
                  "flex items-center transition-colors duration-300",
                  i === step ? "text-ink" : "text-ink-subtle"
                )}
              >
                <span aria-hidden className="mr-[5px] flex w-2.5 justify-center">
                  <span
                    className={cn(
                      "h-2 w-2 rounded-full transition-transform duration-300",
                      bullet,
                      i === step && "scale-125"
                    )}
                  />
                </span>
                {label}
              </dt>
              <dd className="text-ink-subtle max-sm:pl-[15px] sm:ml-2.5">{fmtNum(amounts[i])}</dd>
            </div>
          ))}
        </dl>
      </div>

      <svg
        viewBox={`0 0 ${CHART.width} ${CHART.height}`}
        role="img"
        aria-label={`One dot is ${PER_DOT} ${TOKEN_SYMBOL}.`}
        className="mb-[89px] mt-[76px] block w-full max-lg:my-10"
      >
        {DOTS.map((at, i) => (
          <circle
            key={i}
            r={CHART.radius - LINE / 2}
            strokeWidth={LINE}
            className={cn("transition-[transform,fill,stroke] duration-1000 ease-in-out", PLACES[placeOf(i, step)].dot)}
            style={{ transform: `translate(${at[step * 2] / 10}px, ${at[step * 2 + 1] / 10}px)` }}
          />
        ))}
      </svg>

      <div role="group" aria-label="Steps of the example" className="-my-3 flex gap-[11px]">
        {PLACES.map(({ label }, i) => (
          <button
            key={label}
            type="button"
            aria-label={label}
            aria-pressed={i === step}
            onClick={() => show(i)}
            className="group/step py-3"
          >
            <span
              className={cn(
                "block h-px transition-all duration-300",
                i === step ? "w-12 bg-accent" : "w-6 bg-ink-faint group-hover/step:bg-accent"
              )}
            />
          </button>
        ))}
      </div>
    </div>
  );
}
