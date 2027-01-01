import type { Point } from "./strokes";

/**
 * The viaduct in metres, and the eye that looks at it. The drawing takes every line from here and `at` puts it into
 * perspective, so all of them still meet when a number changes.
 *
 * Along the bridge one counts from the axis of the first pier. Heights begin where the arches start to bend.
 */

/** Every arch is half a circle, fifty feet across. */
export const RADIUS = 7.62;
/** From the axis of one pier to the next. */
export const BAY = 17.07;
/** From the face of the bridge to its back. */
export const DEPTH = 6.2;
/** What the face shows of an arch. */
export const RING = 0.78;
/** Under the arches a pier is wider than the wall above it, and stands out from the face. */
export const PIER = { half: 1.35, out: 0.42 };
export const PARAPET = { bottom: 9.45, top: 10.8 };
/** A place to step aside when a train comes: a box that hangs on the parapet above every second pier. */
export const REFUGE = { half: 1.05, out: 0.55, bottom: 9.2, top: 10.92 };

/** The line bends, and leaves the bend for a straight between two piers. This and the eye are measured from a photograph. */
const BEND = { x: -12.75, z: 66.46, angle: 1.157, radius: 228, end: 10.5 * BAY };
/** One looks from inside the bend, from below the arches. */
const EYE = { height: -2.56, focus: 964, centre: 276, horizon: 241.5 };

/** Where on the paper something is that stands so far along the bridge, so high and so far behind its face. */
export function at(along: number, height: number, behind = 0): Point {
  const straight = Math.max(0, along - BEND.end);
  const angle = BEND.angle - (along - straight) / BEND.radius;
  const [sin, cos] = [Math.sin(angle), Math.cos(angle)];
  const x = BEND.x + BEND.radius * (Math.sin(BEND.angle) - sin) + straight * cos - behind * sin;
  const z = BEND.z + BEND.radius * (cos - Math.cos(BEND.angle)) + straight * sin + behind * cos;
  return [EYE.centre + (EYE.focus * x) / z, EYE.horizon - (EYE.focus * (height - EYE.height)) / z];
}

/** Where the straight goes. Everything that runs along the bridge meets there. */
export const VANISHING: Point = [EYE.centre + EYE.focus / Math.tan(BEND.angle - BEND.end / BEND.radius), EYE.horizon];

/**
 * After the bend the top of the bridge is a straight line on the paper as well: so high where it would meet the left
 * edge, and lower with every pixel to the right.
 */
export const SKYLINE = (() => {
  const [x, y] = at(BEND.end, PARAPET.top);
  const slope = (VANISHING[1] - y) / (VANISHING[0] - x);
  return { start: y - slope * x, slope };
})();

/** The valley falls away from where one stands, and is not quite even. */
export function groundAt(along: number) {
  return -15.5 + 8.3 * Math.exp(-along / 110) + 0.35 * Math.sin(along / 21);
}
