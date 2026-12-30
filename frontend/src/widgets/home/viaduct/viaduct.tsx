import { BAY, SKYLINE } from "./bridge";
import { drawChain, drawViaduct, PAPER, type Lines, type Pen } from "./drawing";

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

const { names, body, bridge } = drawViaduct();

/** The distances go as far as the name. The wider the screen, the further along the bridge that is. */
const CHAINS = [
  { className: undefined, ...drawChain(-1, 3) },
  { className: "max-2xl:hidden", ...drawChain(3, 4) },
  { className: "max-[1919px]:hidden", ...drawChain(4, 6) },
  { className: "max-[2559px]:hidden", ...drawChain(6, 11) },
];

/** So many pixels of the last letter are behind the parapet, and more of the first ones: it is higher there. */
const COVERED = 6.5;
/**
 * Where the letters stand on the paper. The name ends at `--end`, where the content of the page does, and the parapet
 * is lower there the wider the screen is.
 */
const FEET = `calc(${(100 * (SKYLINE.start + COVERED)) / PAPER.height}% + ${SKYLINE.slope} * var(--end))`;

const LINES = "fill-none [stroke-linecap:round] [stroke-linejoin:round]";

/**
 * Tracing paper: one sheet lies on another, and each is drawn a little after the one under it. On a phone more than half
 * of a sheet is out of the screen, and the drawing begins where the screen does.
 */
function Sheet({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${PAPER.width * 10} ${PAPER.height * 10}`}
      preserveAspectRatio="xMinYMin slice"
      style={{ animationDelay: `${delay}ms` }}
      className={`absolute inset-0 h-full w-full motion-safe:animate-draw max-sm:[--undrawn:46.5%] ${LINES}`}
    >
      {children}
    </svg>
  );
}

/** The name lies between the sheets: over the distances, under the bridge. */
function Name({ name, className }: { name: (typeof names)["screen"]; className: string }) {
  return (
    <svg
      viewBox={name.box}
      style={{ animationDelay: "600ms" }}
      className={`absolute bottom-[calc(100%-var(--feet))] motion-safe:animate-draw ${LINES} ${className}`}
    >
      <Drawn pen="edge" d={name.back} />
      <Drawn pen="middle" d={name.front} />
      <Drawn pen="shade" d={name.shade} />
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
 * stands behind the bridge and fills the sky over it. The drawing is low enough for the headline and the buttons to be
 * seen under it.
 *
 * A narrow window shows it smaller rather than less of it. On a phone that would be too small. A phone looks closer, at
 * the part of the bridge that the name stands behind.
 */
export function Viaduct() {
  return (
    <div
      role="img"
      aria-label="Arkenia"
      className="relative h-[45vw] overflow-hidden sm:h-[min(320px,50svh,25vw)]"
    >
      <div
        style={{ "--feet": FEET } as React.CSSProperties}
        className={
          "absolute -left-[115vw] -top-[13vw] h-[60vw] w-[215vw] [--end:calc(215vw-16px)] " +
          "sm:inset-0 sm:h-full sm:w-full sm:[--end:min(100vw-24px,50vw+600px)]"
        }
      >
        <Sheet delay={0}>
          {CHAINS.map(({ className, lines, distances }, i) => (
            <g key={i} className={className}>
              {drawn(lines, "setOut", "axis", "tick")}
              <g className="fill-ink-subtle text-[110px]">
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
            </g>
          ))}
        </Sheet>
        <Name name={names.phone} className="right-4 w-[calc(100vw-32px)] sm:hidden" />
        {/* As high as the sky is, but for the ten pixels under the edge of the window. */}
        <Name
          name={names.screen}
          className="right-[max(24px,50%-600px)] h-[calc(var(--feet)-3%)] max-sm:hidden"
        />
        <Sheet delay={0}>
          <path d={body} className="fill-bg" />
          {drawn(bridge, "setOut", "axis", "soil", "ground")}
        </Sheet>
        <Sheet delay={350}>{drawn(bridge, "boards", "edge", "far", "middle", "near")}</Sheet>
        <Sheet delay={900}>{drawn(bridge, "shade")}</Sheet>
      </div>
    </div>
  );
}
