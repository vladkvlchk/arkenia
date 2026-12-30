import { LETTERS } from "./letters";
import { between, contains, cut, fromPath, gap, straighten, toPath, type Point, type Stroke } from "./strokes";

/**
 * The name, larger or smaller. A small one is not a smaller picture of a large one: it is drawn with the same pens, and
 * there is as much room between its lines.
 */
export function drawName(scale: number, chance: () => number) {
  const letters = LETTERS.map((letter) =>
    fromPath(letter).map((outline) => outline.map(([x, y]): Point => [x * scale, y * scale])),
  );
  return drawBlocks(letters, 17.5 * scale, chance);
}

/** Letters as a row of blocks: the outlines of their faces, and sides as dark as those of the arches. */
export function drawBlocks(letters: Stroke[][], depth: number, chance: () => number) {
  // The eye is to the left of the letters and a little below, and sees their sides from there.
  const behind = ([x, y]: Point): Point => [x - depth, y + depth / 10];
  const sides = letters.flatMap((letter, i) => {
    // A side has nothing in front of it but its own letter and the one before.
    const inFront = letters.slice(Math.max(0, i - 1), i + 1).flat();
    return letter.flatMap((outline) => sidesOf(outline, behind, inFront));
  });
  const edges = [...new Set(sides.flatMap((side) => [side[0], side[side.length - 1]]))];
  // One sees the back of a side where its lines are whole.
  const far = sides.flatMap((side) =>
    runs(side.map(([start, end]) => (start[0] - end[0] > 0.97 * depth ? end : undefined))),
  );

  const points = letters.flat(2);
  const right = Math.max(...points.map(([x]) => x));
  const top = Math.min(...points.map(([, y]) => y));
  return {
    // A line is half a pen wider than what it goes around. The feet need no room, one does not see them.
    box: [-depth - 1, top - 1, right + depth + 2, 1 - top].map((n) => Math.round(n * 10)).join(" "),
    front: toPath(letters.flat().map((outline) => [...outline, outline[0]])),
    back: toPath([...edges, ...far.map(straighten)].filter(isLine)),
    shade: toPath(sides.flatMap((side) => shade(side, depth, chance)).filter(isLine)),
  };
}

/**
 * The sides of a letter that are turned to the eye. Each is a row of lines from the face to the back, close to one
 * another, from edge to edge. A line ends where something stands in front of it.
 */
function sidesOf(outline: Stroke, behind: (point: Point) => Point, inFront: Stroke[]): Stroke[][] {
  const lines = walk(outline).map((point) => {
    const start = between(point, behind(point), 0.02);
    // From a side that is turned away the line goes through the letter itself.
    return contains(inFront, start) ? undefined : cut([start, behind(point)], "outside", inFront)[0];
  });
  const away = lines.indexOf(undefined);
  return runs([...lines.slice(away), ...lines.slice(0, away)]).flatMap((row) => {
    const corners = row.flatMap((_, i) => (bend(row.slice(i - 1, i + 2).map(([start]) => start)) > 0.5 ? [i] : []));
    const ends = [0, ...corners, row.length - 1];
    return ends.slice(1).map((end, i) => row.slice(ends[i], end + 1));
  });
}

/** Lines at equal distances, each as long as a hand makes it. On a side that one hardly sees there is no room for any. */
function shade(side: Stroke[], depth: number, chance: () => number): Stroke[] {
  const [first, last] = [side[0], side[side.length - 1]];
  const room = gap(first, last);
  if (room < 0.12 * distance(first[0], last[0])) return [];
  const count = Math.round(room / 2.9);
  return range(1, count).map((nth) => {
    const [start, end] = side.find((line) => gap(first, line) >= (room * nth) / count) ?? last;
    const length = Math.min(start[0] - end[0], depth * (0.62 + 0.38 * chance()));
    return [start, between(start, end, length / (start[0] - end[0]))];
  });
}

/** Points along an outline, close enough to each other to begin a line at any of them. */
function walk(outline: Stroke): Point[] {
  return outline.flatMap((from, i) => {
    const to = outline[(i + 1) % outline.length];
    const steps = Math.ceil(2 * distance(from, to));
    return range(0, steps).map((step) => between(from, to, step / steps));
  });
}

/** By how much a line turns at the middle one of three points, in radians. */
function bend([before, point, after]: Stroke) {
  if (!after) return 0;
  const turn =
    Math.atan2(after[1] - point[1], after[0] - point[0]) - Math.atan2(point[1] - before[1], point[0] - before[0]);
  return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
}

/** What follows one another without a gap. */
function runs<Item>(items: (Item | undefined)[]): Item[][] {
  const found: Item[][] = [];
  items.forEach((item, i) => {
    if (item === undefined) return;
    if (items[i - 1] === undefined) found.push([]);
    found[found.length - 1].push(item);
  });
  return found;
}

/** In a corner there is no room for more than a dot. */
const isLine = (stroke: Stroke) => distance(stroke[0], stroke[stroke.length - 1]) > 2;

const distance = (from: Point, to: Point) => Math.hypot(to[0] - from[0], to[1] - from[1]);

const range = (from: number, to: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => from + i);
