import { Container } from "@/shared/ui";
import { BAY } from "./bridge";
import { drawViaduct, PAPER, type Pen } from "./drawing";

/** The width of each pen, in tenths of a pixel as the lines are, and its colour. */
const PENS: Record<Pen, { width: number; className: string; dashes?: string }> = {
  setOut: { width: 5, className: "stroke-ink-subtle" },
  axis: { width: 5, className: "stroke-ink-subtle", dashes: "100 25 15 25" },
  tick: { width: 9, className: "stroke-ink" },
  soil: { width: 6, className: "stroke-ink-subtle" },
  ground: { width: 12, className: "stroke-ink" },
  boards: { width: 6, className: "stroke-ink-faint" },
  edge: { width: 8, className: "stroke-ink" },
  far: { width: 11.5, className: "stroke-ink" },
  middle: { width: 14, className: "stroke-ink" },
  near: { width: 17, className: "stroke-ink" },
  shade: { width: 6, className: "stroke-ink" },
};

const { lines, distances } = drawViaduct();

/** Tracing paper: one sheet lies on another, and each is drawn a little after the one under it. */
function Sheet({ pens, delay, children }: { pens: Pen[]; delay: number; children?: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${PAPER.width * 10} ${PAPER.height * 10}`}
      preserveAspectRatio="xMinYMin slice"
      style={{ animationDelay: `${delay}ms` }}
      className="absolute inset-0 h-full w-full fill-none [stroke-linecap:round] [stroke-linejoin:round] motion-safe:animate-draw"
    >
      {pens.map((pen) => (
        <path
          key={pen}
          d={lines[pen]}
          strokeWidth={PENS[pen].width}
          strokeDasharray={PENS[pen].dashes}
          className={PENS[pen].className}
        />
      ))}
      {children}
    </svg>
  );
}

/**
 * The landing opens with a bridge that its architect is still drawing, in place of the header. It leaves room for the
 * headline and the buttons under it, also in a low window.
 */
export function Viaduct() {
  return (
    <div className="relative h-[min(320px,50svh,160px+18vw)] overflow-hidden">
      <div aria-hidden>
        <Sheet pens={["setOut", "axis", "tick", "soil", "ground"]} delay={0}>
          <g className="fill-ink-subtle text-[110px] max-sm:hidden">
            {distances.map(({ x, y, angle }) => (
              <text
                key={x}
                textAnchor="middle"
                transform={`translate(${Math.round(x * 10)} ${Math.round(y * 10)}) rotate(${angle.toFixed(1)})`}
              >
                {BAY}
              </text>
            ))}
          </g>
        </Sheet>
        <Sheet pens={["boards", "edge", "far", "middle", "near"]} delay={350} />
        <Sheet pens={["shade"]} delay={900} />
      </div>
      <Container className="relative flex justify-end pt-6 sm:pt-10">
        <p className="font-serif text-[22px] leading-none tracking-[-0.016em] text-ink sm:text-[30px]">Arkenia</p>
      </Container>
    </div>
  );
}
