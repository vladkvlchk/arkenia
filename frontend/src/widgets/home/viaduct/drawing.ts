import { at, BAY, DEPTH, groundAt, PARAPET, PIER, RADIUS, REFUGE, RING, VANISHING } from "./bridge";
import { drawName } from "./name";
import { cut, gap, toPath, type Point, type Stroke } from "./strokes";

/** The paper, in pixels. A screen shows the left part of it: the wider the screen, the more. */
export const PAPER = { width: 3840, height: 320 };

/**
 * The drawing is still being made. From left to right there are bays with their shades, bays in ink without them,
 * bays that are only set out with a compass, and bays that have no more than an axis. The parapet is in ink over all of
 * them, because the name stands behind it.
 */
const SHADED = 12;
const INKED = 14;
const SET_OUT = 24;
const MARKED = 64;

/** Where the axes end above the parapet, and the distances between them are written. */
const MEASURES = PARAPET.top + 3;

const PENS = ["setOut", "axis", "tick", "ground", "soil", "boards", "edge", "near", "middle", "far", "shade"] as const;
export type Pen = (typeof PENS)[number];
/** What one pen after another has drawn. */
export type Lines = Partial<Record<Pen, string>>;
type Strokes = Partial<Record<Pen, Stroke[]>>;

export function drawViaduct() {
  const bays = range(-1, SET_OUT);
  const chance = unevenHand();
  return {
    // A phone looks closer. There is less of the bridge on it, and the name has to stand behind that.
    names: { phone: drawName(0.57, chance), screen: drawName(0.9, chance) },
    body: toPath([body(), ...bays.filter(hasRefuge).map((bay) => refugeAt(bay * BAY))]),
    paints: paint(),
    bridge: penned([
      ...bays.map(setOut),
      ...bays.map(parapet),
      runOut(),
      ...bays.filter((bay) => bay < INKED).map(ink),
      ...bays.filter((bay) => bay < SHADED).map((bay) => shade(bay, chance)),
      earth(chance),
    ]),
  };
}

function penned(parts: Strokes[]): Lines {
  const used = PENS.filter((pen) => parts.some((part) => part[pen]));
  return Object.fromEntries(used.map((pen) => [pen, toPath(parts.flatMap((part) => part[pen] ?? []))]));
}

/** The distances over some of the bays, from axis to axis. */
export function drawChain(from: number, to: number) {
  const axes = range(from, to).map((bay) => (bay + 1) * BAY);
  return {
    lines: penned([
      {
        setOut: axes.map((axis) => level(axis - BAY, axis, MEASURES)),
        axis: axes.map((axis) => [at(axis, MEASURES), at(axis, PARAPET.top)]),
        tick: axes.map((axis) => {
          const [x, y] = at(axis, MEASURES);
          return [[x - 3, y + 3], [x + 3, y - 3]];
        }),
      },
    ]),
    distances: axes.map((axis) => alongside(axis - BAY / 2, MEASURES + 0.4)),
  };
}

/** What nothing is seen through: the bridge and the ground, from the parapet to the edge of the paper. */
function body(): Point[] {
  const { width, height } = PAPER;
  return [...level(-BAY, SET_OUT * BAY, PARAPET.top), VANISHING, [width, VANISHING[1]], [width, height], [at(-BAY, 0)[0], height]];
}

/**
 * What the brush fills, as far as the ink goes: the stone in the shade, what is seen through the arches, and the stone
 * in the light. Whatever is painted too far lies under the next paint.
 */
function paint() {
  const bays = range(-1, INKED).map(measure);
  const end = INKED * BAY;
  const ground: Point[] = [];
  for (let along = MARKED * BAY; along >= -BAY; along -= 5) ground.push(at(along, groundAt(along), -PIER.out));
  const openings = bays.map(({ opening }) => opening);
  return {
    vault: toPath(openings),
    beyond: toPath(bays.map(throughArch)),
    // The holes in it are the openings.
    stone: toPath([
      [...level(-BAY, end, PARAPET.top), ...upright(end + PIER.half).reverse(), ...ground.filter(([x]) => x < at(end, 0)[0])],
      ...openings,
    ]),
    refuges: toPath(range(-1, INKED + 1).filter(hasRefuge).map((bay) => refugeAt(bay * BAY))),
    land: toPath([[...ground, [ground[ground.length - 1][0], PAPER.height], [PAPER.width, PAPER.height], VANISHING]]),
  };
}

/** What one sees of the land behind the bridge: the part of an arch where its back does not stand in the way. */
function throughArch({ near, middle, far, opening }: ReturnType<typeof measure>): Point[] {
  const behind = DEPTH + PIER.out;
  // Down to below the paper, because the ground between the front and the back is seen as well.
  const side = (along: number): Point[] => [at(along, -100, behind), at(along, 0, behind)];
  const back = [...side(near), ...arc(middle, RADIUS, DEPTH), ...side(far).reverse()];
  return [...cut(opening, "inside", [back]).flat(), ...cut(back, "inside", [opening]).flat()];
}

/** Where the paint gets thin, and where there is no more of it. */
export const PAINTED = { from: at(9 * BAY, 0)[0], to: at((INKED + 0.4) * BAY, 0)[0] };

/** First everything that the ink will follow. It stays under the ink. */
function setOut(bay: number): Strokes {
  const { axis, middle, face, opening, wall } = measure(bay);
  const compass = arc(middle, RADIUS, 0, 2 * Math.PI, Math.PI);
  return {
    axis: [axisAt(axis), level(axis, axis + BAY, 0)],
    setOut: [
      [at(middle - 0.7, 0), at(middle + 0.7, 0)],
      [at(middle, -0.7), at(middle, 0.7)],
      face,
      ...wall(PARAPET.top),
      ...wall(PARAPET.bottom),
      ...(bay < INKED ? cut(compass, "inside", [opening]) : [compass, arc(middle, RADIUS + RING), pierAt(axis)]),
    ],
  };
}

/** Beyond the last circle there are only axes, and the parapet that runs to the vanishing point. The horizon goes on. */
function runOut(): Strokes {
  const from = SET_OUT * BAY;
  return {
    axis: [
      ...range(SET_OUT, MARKED).map((bay) => axisAt(bay * BAY)),
      [at(from, 0), VANISHING],
      [VANISHING, [PAPER.width, VANISHING[1]]],
    ],
    far: [[at(from, PARAPET.top), VANISHING]],
    edge: PARAPET_EDGES.map((height) => [at(from, height), VANISHING]),
  };
}

const axisAt = (axis: number): Stroke => [at(axis, PARAPET.top), at(axis, groundAt(axis) - 1.2)];

/** The nearest lines are the thickest. */
const penFor = (bay: number) => (bay < 2 ? "near" : bay < 6 ? "middle" : "far");

/** Under its top the parapet has the edge of the coping, and at its foot a ledge. */
const PARAPET_EDGES = [PARAPET.top - 0.28, PARAPET.bottom, PARAPET.bottom - 0.22];

/** The top of the bridge, and the box that hangs on it over every second pier. */
function parapet(bay: number): Strokes {
  const { axis, wall } = measure(bay);
  const outline = wall(PARAPET.top);
  const edge = PARAPET_EDGES.flatMap(wall);
  if (hasRefuge(bay)) {
    const box = refugeAt(axis);
    const corner = at(axis - REFUGE.half, REFUGE.bottom, -REFUGE.out);
    outline.push([...box, box[0]], [box[2], corner]);
    edge.push([box[0], corner, box[4]]);
  }
  return { [penFor(bay)]: outline, edge };
}

/** An arch, and the pier at its far end. */
function ink(bay: number): Strokes {
  const { axis, middle, far, face, opening } = measure(bay);
  return {
    [penFor(bay)]: [face, pierAt(axis + BAY)],
    edge: [
      arc(middle, RADIUS + RING),
      // Through the opening one sees the back of the arch and the side of the pier.
      ...cut(arc(middle, RADIUS, DEPTH), "inside", [opening]),
      ...cut(sideOf(far), "inside", [opening]),
    ],
  };
}

/** What is dark, and what the boards of the formwork have left on the face. */
function shade(bay: number, chance: () => number): Strokes {
  const { axis, middle, far, opening } = measure(bay);
  const lines = shadeUnder(middle, far, opening, chance);
  if (hasRefuge(bay)) {
    const [low, high] = refugeAt(axis);
    const count = Math.round((low[1] - high[1]) / 2.4);
    for (let i = 1; i < count; i++) {
      const height = REFUGE.bottom + ((REFUGE.top - REFUGE.bottom) * i) / count;
      lines.push([at(axis - REFUGE.half, height), at(axis - REFUGE.half, height, -REFUGE.out)]);
    }
  }
  return { shade: lines, boards: boardsOf(axis, chance) };
}

/** The ground as a section shows it: a line, and strokes under it. */
function earth(chance: () => number): Strokes {
  const ground: Point[] = [];
  for (let along = -BAY; along < MARKED * BAY; along += 5) ground.push(at(along, groundAt(along), -PIER.out));
  ground.push(VANISHING);
  const soil: Stroke[] = [];
  let x = ground[0][0];
  for (let i = 1; i < ground.length; i++) {
    const [[fromX, fromY], [toX, toY]] = [ground[i - 1], ground[i]];
    for (; x < toX; x += 6 + 6 * chance()) {
      const y = fromY + ((toY - fromY) * (x - fromX)) / (toX - fromX) + 1;
      const length = 5 + 5 * chance();
      if (chance() > 0.25) soil.push([[x, y], [x - length, y + length]]);
    }
  }
  return { ground: [ground], soil };
}

/** What the lines of a bay are taken from. A bay goes from the axis of its pier to the next one. */
function measure(bay: number) {
  const axis = bay * BAY;
  const middle = axis + BAY / 2;
  const [near, far] = [axis + PIER.half, axis + BAY - PIER.half];
  const face = arc(middle, RADIUS);
  // Every bay has a refuge at one of its ends. Nothing is seen of the wall behind it.
  const refuge = hasRefuge(bay) ? bay : bay + 1;
  const hidden = refuge < SET_OUT ? [refugeAt(refuge * BAY)] : [];
  return {
    axis,
    middle,
    near,
    far,
    face,
    opening: [...upright(near), ...face, ...upright(far).reverse()],
    wall: (height: number) => cut(level(axis, axis + BAY, height), "outside", hidden),
  };
}

const hasRefuge = (bay: number) => bay % 2 === 0;

/** A part of a circle around the middle of a bay. Half of it is an arch, the other half is only there to draw it. */
function arc(middle: number, radius: number, behind = 0, from = Math.PI, to = 0): Point[] {
  // The larger it is on the paper, the more points it takes to look round.
  const parts = Math.ceil(4 * Math.sqrt(at(middle, 0)[1] - at(middle, radius)[1]));
  return Array.from({ length: parts + 1 }, (_, i) => {
    const angle = from + ((to - from) * i) / parts;
    return at(middle + radius * Math.cos(angle), radius * Math.sin(angle), behind);
  });
}

/** A level line, which bends with the bridge. */
function level(from: number, to: number, height: number, behind = 0): Point[] {
  const parts = Math.ceil((to - from) / 5);
  return Array.from({ length: parts + 1 }, (_, i) => at(from + ((to - from) * i) / parts, height, behind));
}

/** An edge of a pier, from the ground to the arches. */
function upright(along: number): Point[] {
  return [at(along, groundAt(along), -PIER.out), at(along, 0, -PIER.out)];
}

function pierAt(axis: number): Point[] {
  return [...upright(axis - PIER.half), ...upright(axis + PIER.half).reverse()];
}

/** The side of a pier, from one of its uprights to the back of the bridge and down to the ground again. */
function sideOf(along: number): Point[] {
  const [ground, back] = [groundAt(along), DEPTH + PIER.out];
  return [at(along, 0, -PIER.out), at(along, 0, back), at(along, ground, back), at(along, ground, -PIER.out)];
}

function refugeAt(axis: number): Point[] {
  const { half, out, bottom, top } = REFUGE;
  return [
    at(axis - half, bottom),
    at(axis - half, top),
    at(axis - half, top, -out),
    at(axis + half, top, -out),
    at(axis + half, bottom, -out),
    at(axis + half, bottom),
  ];
}

/** Under an arch and down its pier: dark at the top, light at the bottom. The lines follow the boards. */
function shadeUnder(middle: number, pier: number, opening: Stroke, chance: () => number): Stroke[] {
  const lines: Stroke[] = [];
  const ground = groundAt(pier);
  // Down the pier one goes on measuring the way that began on the arch.
  const start = 0.75 * Math.PI * RADIUS;
  let last: Stroke | undefined;
  for (let left = start; left > ground + 0.3; left -= 0.03) {
    const angle = left / RADIUS;
    const [along, height, out] =
      left > 0 ? [middle + RADIUS * Math.cos(angle), RADIUS * Math.sin(angle), 0] : [pier, left, PIER.out];
    const light = angle > Math.PI / 2 ? 0 : (RADIUS - height) / (RADIUS - ground);
    const [seen] = cut([at(along, height, -out), at(along, height, DEPTH + out)], "inside", [opening]);
    if (!seen || (last && gap(last, seen) < 2.6 + 6 * light ** 1.5)) continue;
    last = seen;
    const [[x, y], [endX, endY]] = seen;
    const reach = 1 - 0.3 * light ** 2 - (0.18 + 0.3 * light) * chance();
    lines.push([[x, y], [x + (endX - x) * reach, y + (endY - y) * reach]]);
  }
  return lines;
}

/** Broken lines on the wall over a pier, between two arches, and on the pier. */
function boardsOf(axis: number, chance: () => number): Stroke[] {
  const lines: Stroke[] = [];
  const metre = at(axis, 0)[1] - at(axis, 1)[1];
  const board = Math.max(0.62, 5 / metre);
  const row = (half: number, height: number, behind = 0) => {
    for (let from = axis - half; from < axis + half; ) {
      const to = Math.min(axis + half, from + 0.8 + 4 * chance());
      if (to - from > 0.3 && chance() > 0.42) lines.push(level(from, to, height, behind));
      from = to + 0.3 + 1.6 * chance();
    }
  };
  const ring = RADIUS + RING + 0.25;
  for (let height = 0.55; height < PARAPET.bottom - 0.3; height += board) {
    row(BAY / 2 - (height < ring ? Math.sqrt(ring ** 2 - height ** 2) : 0), height);
  }
  for (let height = -0.7; height > groundAt(axis) + 0.3; height -= board) row(PIER.half - 0.1, height, -PIER.out);
  return lines;
}

/** Where a number stands that follows the bridge. */
function alongside(along: number, height: number) {
  const [[x, y], [nextX, nextY]] = [at(along, height), at(along + 1, height)];
  return { x, y, angle: (Math.atan2(nextY - y, nextX - x) * 180) / Math.PI };
}

const range = (from: number, to: number) => Array.from({ length: to - from }, (_, i) => from + i);

/** No two lines of a hand are alike. These are, every time the page is made. */
function unevenHand() {
  let seed = 7;
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
