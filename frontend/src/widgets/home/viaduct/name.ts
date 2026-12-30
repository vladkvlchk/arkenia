import { at, BAY, PARAPET } from "./bridge";
import { LETTERS, WORD } from "./letters";
import { between, contains, cut, fromPath, gap, toPath, type Point, type Stroke } from "./strokes";

/** Where the name stands on the bridge: the bay it begins in, how many it takes, and the metres of its capital. */
export type Place = { from: number; bays: number; capital: number };

/**
 * How the letters stand on the deck, as parts of a capital: how far down they go behind the parapet, and where their
 * faces and their backs are. The back of a stem is hidden behind its face, or it would look like a second stem.
 */
const HIDDEN = 0.15;
const FACE = 0.08;
const BACK = 0.22;

/** The name as a row of blocks behind the parapet, empty in front and dark at the sides, as the arches are. */
export function drawName({ from, bays, capital }: Place, chance: () => number) {
  const put = ([x, y]: Point, behind: number) =>
    at(
      (from + (x / WORD.width) * bays) * BAY,
      PARAPET.top - (HIDDEN + y / WORD.capital) * capital,
      behind * capital
    );
  const letters = LETTERS.flatMap(fromPath);
  const front = letters.map((letter) => letter.map((point) => put(point, FACE)));
  const back = letters.map((letter) => letter.map((point) => put(point, BACK)));

  const shade: Stroke[] = [];
  for (const letter of letters) {
    let last: Stroke | undefined;
    for (const point of walk(letter)) {
      const [edge, end] = [put(point, FACE), put(point, BACK)];
      if (last && gap(last, [edge, end]) < 2.6) continue;
      // Half of the sides are turned away. From there a line would go behind the letter itself.
      const start = between(edge, end, 0.02);
      if (contains(front, start)) continue;
      last = [edge, end];
      shade.push(...cut([start, between(edge, end, 0.62 + 0.38 * chance())], "outside", front).slice(0, 1));
    }
  }

  return {
    front: toPath(front.map(closed)),
    back: toPath(back.flatMap((letter) => cut(closed(letter), "outside", front))),
    shade: toPath(shade),
  };
}

const closed = (outline: Stroke): Stroke => [...outline, outline[0]];

/** Points along an outline, close enough to each other to begin a line at any of them. */
function* walk(outline: Stroke) {
  for (const [i, from] of outline.entries()) {
    const to = outline[(i + 1) % outline.length];
    const steps = Math.ceil(2 * Math.hypot(to[0] - from[0], to[1] - from[1]));
    for (let step = 0; step < steps; step++) yield between(from, to, step / steps);
  }
}
