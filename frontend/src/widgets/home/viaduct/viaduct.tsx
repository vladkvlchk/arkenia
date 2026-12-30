import { Container } from "@/shared/ui";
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

const { name, body, bridge } = drawViaduct();

/** The distances go as far as the name. The wider the screen, the further along the bridge that is. */
const CHAINS = [
  { className: undefined, ...drawChain(-1, 1) },
  { className: "max-sm:hidden", ...drawChain(1, 8) },
  { className: "max-xl:hidden", ...drawChain(8, 10) },
  { className: "max-2xl:hidden", ...drawChain(10, 12) },
  { className: "max-[1919px]:hidden", ...drawChain(12, 16) },
];

/** The letters with their edges take 75 pixels over the line that they stand on, and a little under it. */
const NAME = { above: 75, box: "-95 -750 3717 785" };
/** So much of the last letter is behind the parapet. It is higher where the first ones stand, and covers more of them. */
const COVERED = 6.5;
/** The name ends where the content of the page does. The wider the screen, the lower the parapet is there. */
const NAME_TOP = `calc(${(100 * (SKYLINE.start + COVERED - NAME.above)) / PAPER.height}% + ${SKYLINE.slope} * min(100vw - 24px, 50vw + 600px))`;

const LINES = "fill-none [stroke-linecap:round] [stroke-linejoin:round]";

/** Tracing paper: one sheet lies on another, and each is drawn a little after the one under it. */
function Sheet({ delay, children }: { delay: number; children: React.ReactNode }) {
  return (
    <svg
      viewBox={`0 0 ${PAPER.width * 10} ${PAPER.height * 10}`}
      preserveAspectRatio="xMinYMin slice"
      style={{ animationDelay: `${delay}ms` }}
      className={`absolute inset-0 h-full w-full motion-safe:animate-draw ${LINES}`}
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
 * stands behind the bridge. The drawing is low enough for the headline and the buttons to be seen under it.
 *
 * A narrow window shows it smaller rather than less of it. On a phone that would be too small: there one sees only the
 * first arches, and the name in the corner over them.
 */
export function Viaduct() {
  return (
    <div
      role="img"
      aria-label="Arkenia"
      className="relative h-[min(320px,50svh,59vw)] overflow-hidden sm:h-[min(320px,50svh,27vw)]"
    >
      <Sheet delay={0}>
        {CHAINS.map(({ className, lines, distances }, i) => (
          <g key={i} className={className}>
            {drawn(lines, "setOut", "axis", "tick")}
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
          </g>
        ))}
      </Sheet>
      <Container style={{ animationDelay: "600ms" }} className="absolute inset-0 flex justify-end motion-safe:animate-draw">
        {/* 24.5 % is the height of its box on the paper: the name and the bridge are of one scale. */}
        <svg
          viewBox={NAME.box}
          style={{ "--name-top": NAME_TOP } as React.CSSProperties}
          className={`relative top-[13.3%] h-[19.1%] shrink-0 sm:top-[--name-top] sm:h-[24.5%] ${LINES}`}
        >
          <Drawn pen="edge" d={name.back} />
          <Drawn pen="middle" d={name.front} />
          <Drawn pen="shade" d={name.shade} />
        </svg>
      </Container>
      <Sheet delay={0}>
        <path d={body} className="fill-bg" />
        {drawn(bridge, "setOut", "axis", "soil", "ground")}
      </Sheet>
      <Sheet delay={350}>{drawn(bridge, "boards", "edge", "far", "middle", "near")}</Sheet>
      <Sheet delay={900}>{drawn(bridge, "shade")}</Sheet>
    </div>
  );
}
