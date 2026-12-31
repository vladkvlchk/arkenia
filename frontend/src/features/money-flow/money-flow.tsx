"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { PeriodSelect, Section, TokenAmount } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { fmtMoney } from "@/shared/lib/format";
import { isWithin, type Period } from "@/shared/lib/period";
import { TOKEN_SYMBOL } from "@/shared/config";
import type { Cohort } from "@/entities/campaign";
import { groupRounds, layOut, type Flow, type FlowNode, type FlowRibbon, type FlowRound } from "./flow";
import { FlowDots } from "./flow-dots";

/** Of the plot, without what is written around it. */
const HEIGHT = 336;
const NODE = 10;
const COLUMNS = ["Investors", "Pool", "Deployment", "Result"];

interface MoneyFlowProps {
  cohorts: Cohort[];
  /** What waits in the pool now. */
  refundable: number;
}

/** What became of the money in a campaign: how much still waits, how much went to work, and how much came back. */
export function MoneyFlow({ cohorts, refundable }: MoneyFlowProps) {
  const [period, setPeriod] = useState<Period>("all");
  const rounds = groupRounds(
    cohorts.filter((c) => isWithin(c.formedAt, period)),
    cohorts.length
  );
  // The dates come from the server, the amounts from the chain.
  const dated = cohorts.some((c) => c.formedAt);

  return (
    <Section title="Money flow" end={dated && <PeriodSelect value={period} onValueChange={setPeriod} />}>
      <div className="rounded-xl border border-line bg-surface px-4 pb-6 pt-7 sm:px-6">
        {rounds.length === 0 && refundable === 0 ? (
          <p className="py-16 text-center text-sm text-ink-subtle">
            {cohorts.length === 0
              ? "There is no money in this campaign yet. The first deposit starts the picture."
              : "Nothing was sent to work in this period."}
          </p>
        ) : (
          <>
            <Chart rounds={rounds} refundable={refundable} />
            <Legend rounds={rounds} refundable={refundable} />
          </>
        )}
      </div>
    </Section>
  );
}

interface ChartProps {
  rounds: FlowRound[];
  refundable: number;
}

function Chart({ rounds, refundable }: ChartProps) {
  const box = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(742);
  useLayoutEffect(() => {
    const measure = () => setWidth(box.current?.clientWidth || 742);
    measure();
    const resized = new ResizeObserver(measure);
    if (box.current) resized.observe(box.current);
    return () => resized.disconnect();
  }, []);

  const flow = layOut(rounds, refundable, HEIGHT);
  const last = COLUMNS.length - 1;
  const step = (width - NODE) / last;

  return (
    <div ref={box}>
      <div className="relative">
        <Plot flow={flow} width={width} step={step} />
        <FlowDots ribbons={flow.ribbons} width={width} height={HEIGHT} step={step} inset={NODE} />
      </div>
      <div aria-hidden className="relative mt-3 h-4 text-xs text-ink-subtle">
        {COLUMNS.map((label, i) => (
          <span
            key={label}
            // On a narrow phone the longest name would run into the next one.
            className={cn("absolute top-0", step < 105 && i > 0 && i < last && "-translate-x-1/4")}
            style={i === last ? { right: 0 } : { left: i * step }}
          >
            {label}
          </span>
        ))}
      </div>
      <ul className="sr-only">
        {rounds.map((r) => (
          <li key={r.label}>
            {r.label}: {fmtMoney(r.sent)} {TOKEN_SYMBOL} sent to work, {fmtMoney(r.returned)} {TOKEN_SYMBOL} returned as
            profit.
          </li>
        ))}
        <li>
          Refundable: {fmtMoney(refundable)} {TOKEN_SYMBOL}.
        </li>
      </ul>
    </div>
  );
}

interface Pointed {
  item: FlowNode | FlowRibbon;
  key: string;
  x: number;
  y: number;
}

function Plot({ flow, width, step }: { flow: Flow; width: number; step: number }) {
  const [pointed, setPointed] = useState<Pointed>();

  /** What it is and how much, beside the pointer. A tap leaves it there until the next one. */
  function onPointer(key: string, item: FlowNode | FlowRibbon) {
    const show = (e: React.PointerEvent<SVGElement>) => {
      const plot = e.currentTarget.ownerSVGElement!.getBoundingClientRect();
      e.stopPropagation();
      setPointed({ key, item, x: e.clientX - plot.left, y: e.clientY - plot.top });
    };
    return { onPointerMove: show, onPointerDown: show };
  }

  return (
    <>
      <svg
        aria-hidden
        width={width}
        height={HEIGHT}
        className="block fill-work"
        onPointerDown={() => setPointed(undefined)}
        onPointerLeave={(e) => e.pointerType !== "touch" && setPointed(undefined)}
      >
        {flow.ribbons.map((ribbons, column) =>
          ribbons.map((r) => {
            const key = `${column} ${r.label}`;
            return (
              <path
                key={key}
                d={shape(r, column * step + NODE, (column + 1) * step)}
                fillOpacity={pointed?.key === key ? r.tone + 0.3 : r.tone}
                className="fill-pool transition-[fill-opacity] duration-150"
                {...onPointer(key, r)}
              />
            );
          })
        )}
        {flow.columns.map((nodes, column) =>
          nodes.map((n) => (
            <rect
              key={n.label}
              x={column * step}
              y={n.y}
              width={NODE}
              height={n.height}
              rx={Math.min(2, n.height / 2)}
              fillOpacity={n.tone}
              {...onPointer(`${column} node ${n.label}`, n)}
            />
          ))
        )}
      </svg>
      {pointed && (
        <div
          aria-hidden
          style={{ left: `clamp(76px, ${pointed.x}px, calc(100% - 76px))`, top: pointed.y - 12 }}
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg border border-line bg-surface px-3 py-2 text-center shadow-card"
        >
          <TokenAmount value={pointed.item.value} className="block text-sm text-ink" />
          <span className="mt-0.5 block text-xs text-ink-subtle">{pointed.item.label}</span>
        </div>
      )}
    </>
  );
}

/** A band that leaves one node and enters another level. */
function shape({ from, to, height }: FlowRibbon, left: number, right: number) {
  const middle = (left + right) / 2;
  return [
    `M${left} ${from}`,
    `C${middle} ${from} ${middle} ${to} ${right} ${to}`,
    `v${height}`,
    `C${middle} ${to + height} ${middle} ${from + height} ${left} ${from + height}`,
    "Z",
  ].join("");
}

function Legend({ rounds, refundable }: ChartProps) {
  return (
    <ul aria-hidden className="mt-3 flex flex-wrap justify-end gap-x-5 gap-y-1.5 text-xs text-ink-subtle">
      {rounds.map(({ label, tone }) => (
        <Key key={label} label={label} tone={tone} />
      ))}
      {refundable > 0 && <Key label="Refundable" className="bg-work/20" />}
    </ul>
  );
}

function Key({ label, tone, className }: { label: string; tone?: number; className?: string }) {
  return (
    <li className="flex items-center gap-1.5">
      <span className={cn("h-2.5 w-2.5 rounded-[2px]", className ?? "bg-work")} style={{ opacity: tone }} />
      {label}
    </li>
  );
}
