import { stopColour } from "@/shared/lib/stop-colour";
import { BAY, SKYLINE, VANISHING } from "./bridge";
import { drawChain, drawViaduct, PAINTED, PAPER, type Lines, type Pen } from "./drawing";

/** The width of each pen, in tenths of a pixel as the lines are, and its colour. */
const PENS: Record<Pen, { width: number; className: string; dashes?: string }> = {
  setOut: { width: 5, className: "stroke-pen/70" },
  axis: { width: 5, className: "stroke-pen/70", dashes: "100 25 15 25" },
  tick: { width: 9, className: "stroke-pen" },
  soil: { width: 6, className: "stroke-pen/70" },
  ground: { width: 12, className: "stroke-pen" },
  boards: { width: 6, className: "stroke-pen/45" },
  edge: { width: 8, className: "stroke-pen" },
  far: { width: 11.5, className: "stroke-pen" },
  middle: { width: 14, className: "stroke-pen" },
  near: { width: 17, className: "stroke-pen" },
  shade: { width: 6, className: "stroke-pen" },
};

const { names, body, paints, bridge } = drawViaduct();

/** The distances go as far as the name. The wider the screen, the further along the bridge that is. */
const CHAINS = [
  { className: undefined, ...drawChain(-1, 4) },
  { className: "max-2xl:hidden", ...drawChain(4, 5) },
  { className: "max-[1919px]:hidden", ...drawChain(5, 8) },
  { className: "max-[2559px]:hidden", ...drawChain(8, 13) },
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
function Sheet({ delay, className = "", children }: { delay: number; className?: string; children: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${PAPER.width * 10} ${PAPER.height * 10}`}
      preserveAspectRatio="xMinYMin slice"
      style={{ animationDelay: `${delay}ms` }}
      className={`absolute inset-0 h-full w-full motion-safe:animate-draw max-sm:[--undrawn:46.5%] ${LINES} ${className}`}
    >
      {children}
    </svg>
  );
}

/**
 * The name lies between the sheets: over the distances, under the bridge. Its letters are washed, with less and less paint
 * towards the bridge, which stands out in front of them that way.
 */
function Name({ size, className }: { size: keyof typeof names; className: string }) {
  const { box, back, shade, front } = names[size];
  // One of the two names is always hidden, and what is hidden has no gradient to lend. So each has its own.
  const id = `wash-${size}`;
  const washed = `url(#${id})`;

  return (
    <svg
      viewBox={box}
      style={{ animationDelay: "600ms" }}
      // By day the dark grains are in the sky only, and the letters stand out clean. By night they lie on the letters as
      // well, like wear on gold.
      className={`absolute bottom-[calc(100%-var(--feet))] z-[1] motion-safe:animate-draw dark:z-0 ${LINES} ${className}`}
    >
      <linearGradient id={id} x2="0" y2="1">
        <stop style={stopColour("name")} />
        <stop offset="1" style={stopColour("name-low")} />
      </linearGradient>
      <Drawn pen="edge" d={back} />
      <Drawn pen="shade" d={shade} />
      {/* A darker outline would make the wash look dirty. */}
      <path d={front} fillRule="evenodd" strokeWidth={PENS.middle.width} fill={washed} stroke={washed} />
    </svg>
  );
}

function Drawn({ pen, d }: { pen: Pen; d?: string }) {
  const { width, className, dashes } = PENS[pen];
  return <path d={d} strokeWidth={width} strokeDasharray={dashes} className={className} />;
}

const drawn = (lines: Lines, ...pens: Pen[]) => pens.map((pen) => <Drawn key={pen} pen={pen} d={lines[pen]} />);

/** The brush comes after the pen, and has not got as far. */
function Paints() {
  const [width, height, horizon] = [PAPER.width, PAPER.height, VANISHING[1]].map((n) => n * 10);
  const land = stopColour("land");

  return (
    <>
      <linearGradient id="dry" gradientUnits="userSpaceOnUse" x1={PAINTED.from * 10} x2={PAINTED.to * 10}>
        <stop stopColor="#fff" />
        <stop offset="1" stopColor="#fff" stopOpacity="0" />
      </linearGradient>
      <mask id="painted" maskUnits="userSpaceOnUse">
        <rect width={width} height={height} fill="url(#dry)" />
      </mask>
      {/* Through the arches: the land is pale in the distance, and ends at the horizon. */}
      <linearGradient id="view" gradientUnits="userSpaceOnUse" x2="0" y1={horizon} y2={height}>
        <stop stopOpacity="0" />
        <stop style={land} stopOpacity="0.45" />
        <stop offset="0.75" style={land} />
      </linearGradient>
      {/* In front of the bridge it runs out into the page. */}
      <linearGradient id="meadow" gradientUnits="userSpaceOnUse" x2="0" y1={height * 0.9} y2={height}>
        <stop style={land} />
        <stop offset="1" style={land} stopOpacity="0" />
      </linearGradient>
      <g mask="url(#painted)">
        <path d={paints.vault} className="fill-paint-vault" />
        <path d={paints.beyond} className="fill-paint-sky-low" />
        <path d={paints.beyond} fill="url(#view)" />
        <path d={paints.stone} fillRule="evenodd" className="fill-paint-stone" />
        <path d={paints.refuges} className="fill-paint-stone" />
        <path d={paints.land} fill="url(#meadow)" />
      </g>
    </>
  );
}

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
          "sm:inset-0 sm:h-full sm:w-full sm:[--end:min(100vw-24px,50vw+600px)] " +
          "grain isolate [--grain-fade:linear-gradient(#000_60%,transparent_97%)]"
        }
      >
        <div className="absolute inset-0 bg-gradient-to-b from-paint-sky to-paint-sky-low to-75%" />
        <Sheet delay={0}>
          {CHAINS.map(({ className, lines, distances }, i) => (
            <g key={i} className={className}>
              {drawn(lines, "setOut", "axis", "tick")}
              <g className="fill-pen/80 text-[110px]">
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
        <Name size="phone" className="right-4 w-[calc(100vw-32px)] sm:hidden" />
        {/* Not quite as high as the sky is. */}
        <Name size="screen" className="right-[max(24px,50%-600px)] h-[calc(var(--feet)*0.86)] max-sm:hidden" />
        {/* The dark grains stay under the bridge: they are of the sky, and stone would look dirty with them. */}
        <Sheet delay={0} className="z-[1]">
          <path d={body} className="fill-bg" />
          <Paints />
          {drawn(bridge, "setOut", "axis", "soil", "ground")}
        </Sheet>
        <Sheet delay={350} className="z-[1]">
          {drawn(bridge, "boards", "edge", "far", "middle", "near")}
        </Sheet>
        <Sheet delay={900} className="z-[1]">
          {drawn(bridge, "shade")}
        </Sheet>
      </div>
    </div>
  );
}
