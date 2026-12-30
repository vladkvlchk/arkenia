import { BAY } from "./bridge";
import { drawViaduct, PAPER, type Lines, type Pen, type Screen } from "./drawing";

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

const { over, body, bridge } = drawViaduct();

const SCREENS: { screen: Screen; className: string }[] = [
  { screen: "wide", className: "max-lg:hidden" },
  { screen: "narrow", className: "lg:hidden" },
];

/** Tracing paper: one sheet lies on another, and each is drawn a little after the one under it. */
function Sheet({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${PAPER.width * 10} ${PAPER.height * 10}`}
      preserveAspectRatio="xMinYMin slice"
      style={{ animationDelay: `${delay}ms` }}
      className="absolute inset-0 h-full w-full fill-none [stroke-linecap:round] [stroke-linejoin:round] motion-safe:animate-draw"
    >
      {children}
    </svg>
  );
}

function Drawn({ pen, d }: { pen: Pen; d?: string }) {
  const { width, className, dashes } = PENS[pen];
  return <path d={d} strokeWidth={width} strokeDasharray={dashes} className={className} />;
}

const drawn = (lines: Lines, ...pens: Pen[]) => pens.map((pen) => <Drawn key={pen} pen={pen} d={lines[pen]} />);

/**
 * The landing opens with a bridge that its architect is still drawing, in place of the header. The name of the site
 * stands behind the parapet. The drawing is low enough for the headline and the buttons to be seen under it, and on a
 * phone for all of the name to fit.
 */
export function Viaduct() {
  return (
    <div role="img" aria-label="Arkenia" className="relative h-[min(320px,50svh,59vw)] overflow-hidden">
      <Sheet delay={0}>
        {SCREENS.map(({ screen, className }) => (
          <g key={screen} className={className}>
            {drawn(over[screen].chain, "setOut", "axis", "tick")}
            <g className="fill-ink-subtle text-[110px] max-sm:hidden">
              {over[screen].distances.map(({ x, y, angle }) => (
                <text
                  key={x}
                  textAnchor="middle"
                  transform={`translate(${Math.round(x * 10)} ${Math.round(y * 10)}) rotate(${angle.toFixed(1)})`}
                >
                  {BAY}
                </text>
              ))}
            </g>
          </g>
        ))}
      </Sheet>
      <Sheet delay={350}>
        {SCREENS.map(({ screen, className }) => (
          <g key={screen} className={className}>
            <Drawn pen="edge" d={over[screen].name.back} />
            <Drawn pen="middle" d={over[screen].name.front} />
          </g>
        ))}
      </Sheet>
      <Sheet delay={900}>
        {SCREENS.map(({ screen, className }) => (
          <g key={screen} className={className}>
            <Drawn pen="shade" d={over[screen].name.shade} />
          </g>
        ))}
      </Sheet>
      <Sheet delay={0}>
        <path d={body} className="fill-bg" />
        {drawn(bridge, "setOut", "axis", "soil", "ground")}
      </Sheet>
      <Sheet delay={350}>{drawn(bridge, "boards", "edge", "far", "middle", "near")}</Sheet>
      <Sheet delay={900}>{drawn(bridge, "shade")}</Sheet>
    </div>
  );
}
