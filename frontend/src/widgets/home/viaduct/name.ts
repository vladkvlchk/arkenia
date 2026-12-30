import { LETTERS } from "./letters";
import { between, contains, cut, fromPath, gap, toPath, type Point, type Stroke } from "./strokes";

/** Letters have a back. The eye is to the left of them and a little below, and sees them from there. */
const behind = ([x, y]: Point): Point => [x - 9.5, y + 1];

/** The name as a row of blocks, empty in front and dark at the sides, as the arches are. */
export function drawName(chance: () => number) {
  const front = LETTERS.flatMap(fromPath);
  const shade: Stroke[] = [];
  for (const letter of front) {
    let last: Stroke | undefined;
    for (const edge of walk(letter)) {
      const side = [edge, behind(edge)];
      if (last && gap(last, side) < 2.6) continue;
      // Half of the sides are turned away. From there a line would go behind the letter itself.
      const start = between(edge, behind(edge), 0.02);
      if (contains(front, start)) continue;
      const [seen] = cut([start, between(edge, behind(edge), 0.62 + 0.38 * chance())], "outside", front);
      // In a corner a line would be no more than a dot.
      if (!seen || Math.hypot(seen[1][0] - seen[0][0], seen[1][1] - seen[0][1]) < 1) continue;
      last = side;
      shade.push(seen);
    }
  }
  return {
    front: toPath(front.map(closed)),
    back: toPath(front.flatMap((letter) => cut(closed(letter.map(behind)), "outside", front))),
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
