export type Point = readonly [x: number, y: number];
export type Stroke = readonly Point[];

/** What is left of a stroke inside an outline, or outside of it. Lines that something stands in front of end there. */
export function cut(stroke: Stroke, side: "inside" | "outside", outline: Stroke): Stroke[] {
  const parts: Point[][] = [];
  let joined = false;
  for (let i = 1; i < stroke.length; i++) {
    const [from, to] = [stroke[i - 1], stroke[i]];
    const ends = [0, ...crossings(from, to, outline), 1];
    for (let j = 1; j < ends.length; j++) {
      if (contains(outline, between(from, to, (ends[j - 1] + ends[j]) / 2)) !== (side === "inside")) {
        joined = false;
        continue;
      }
      if (!joined) parts.push([between(from, to, ends[j - 1])]);
      parts[parts.length - 1].push(between(from, to, ends[j]));
      joined = true;
    }
  }
  return parts;
}

/** Two strokes as far from each other as they are on the paper, whatever they stand for. */
export function gap([a, b]: Stroke, [c, d]: Stroke) {
  const [x, y] = [b[0] - a[0], b[1] - a[1]];
  const [middleX, middleY] = [(c[0] + d[0] - a[0] - b[0]) / 2, (c[1] + d[1] - a[1] - b[1]) / 2];
  return Math.abs(middleX * y - middleY * x) / Math.hypot(x, y);
}

/**
 * All the strokes of a pen as one path. It is written in whole tenths, each point counted from the one before:
 * the page carries it as text, and this is half as long.
 */
export function toPath(strokes: Stroke[]) {
  return strokes
    .map((stroke) => {
      let [x, y] = [0, 0];
      return stroke
        .map((point, i) => {
          const [nextX, nextY] = [Math.round(point[0] * 10), Math.round(point[1] * 10)];
          const step = i === 0 ? `M${nextX} ${nextY}` : `l${nextX - x} ${nextY - y}`;
          [x, y] = [nextX, nextY];
          return step;
        })
        .join("");
    })
    .join("")
    .replace(/ -/g, "-");
}

function between(from: Point, to: Point, part: number): Point {
  return [from[0] + (to[0] - from[0]) * part, from[1] + (to[1] - from[1]) * part];
}

/** Where a line crosses an outline, as parts of the line. */
function crossings(from: Point, to: Point, outline: Stroke) {
  const [x, y] = [to[0] - from[0], to[1] - from[1]];
  return outline
    .flatMap((corner, i) => {
      const next = outline[(i + 1) % outline.length];
      const [sideX, sideY] = [next[0] - corner[0], next[1] - corner[1]];
      const [awayX, awayY] = [corner[0] - from[0], corner[1] - from[1]];
      const turn = x * sideY - y * sideX;
      const onLine = (awayX * sideY - awayY * sideX) / turn;
      const onSide = (awayX * y - awayY * x) / turn;
      return onLine > 0 && onLine < 1 && onSide >= 0 && onSide <= 1 ? [onLine] : [];
    })
    .sort((a, b) => a - b);
}

function contains(outline: Stroke, [x, y]: Point) {
  let inside = false;
  outline.forEach(([ax, ay], i) => {
    const [bx, by] = outline[(i + 1) % outline.length];
    if (ay > y !== by > y && x < ax + ((bx - ax) * (y - ay)) / (by - ay)) inside = !inside;
  });
  return inside;
}
