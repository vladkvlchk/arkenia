import { render, screen } from "@testing-library/react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { at, BAY, groundAt, PARAPET, SKYLINE, VANISHING } from "./bridge";
import { drawChain, drawViaduct, PAINTED, PAPER } from "./drawing";
import { LETTERS } from "./letters";
import { drawBlocks, drawName } from "./name";
import { between, contains, fromPath, type Point, type Stroke } from "./strokes";
import { Viaduct } from "./viaduct";

/** The axes of the piers, from the one at the left edge of the paper to the last one that is marked. */
const AXES = Array.from({ length: 64 }, (_, pier) => pier * BAY);

const linesOf = ({ front, back, shade }: ReturnType<typeof drawName>) => [front, back, shade];
const endOf = (outlines: Stroke[]) => Math.max(...outlines.flat().map(([x]) => x));

describe("the bridge in perspective", () => {
  it("goes away to the right, and gets smaller all the way", () => {
    const metres = AXES.map((axis) => at(axis, 0)[1] - at(axis, 1)[1]);
    const places = AXES.map((axis) => at(axis, 0)[0]);

    expect(metres).toEqual([...metres].sort((a, b) => b - a));
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("stands upright", () => {
    for (const axis of AXES) expect(at(axis, groundAt(axis))[0]).toBeCloseTo(at(axis, PARAPET.top)[0]);
  });

  it("fits the height of the paper", () => {
    for (const axis of AXES) {
      expect(at(axis, PARAPET.top)[1]).toBeGreaterThan(0);
      expect(at(axis, groundAt(axis))[1]).toBeLessThan(PAPER.height);
    }
  });

  it("has a straight skyline after the bend, which the name is placed by", () => {
    for (const axis of AXES.slice(11)) {
      const [x, y] = at(axis, PARAPET.top);
      expect(y).toBeCloseTo(SKYLINE.start + SKYLINE.slope * x);
    }
  });

  it("runs to its vanishing point", () => {
    const veryFar = 1e9 * BAY;

    for (const height of [PARAPET.top, 0, groundAt(veryFar)]) {
      const [x, y] = at(veryFar, height);
      expect(x).toBeCloseTo(VANISHING[0], 1);
      expect(y).toBeCloseTo(VANISHING[1], 1);
    }
  });
});

describe("the drawing", () => {
  const { names, body, paints, bridge } = drawViaduct();

  it("has lines for every pen and shapes for every paint, and no broken ones", () => {
    const paths = [
      body,
      ...Object.values(paints),
      ...Object.values(names).flatMap(linesOf),
      ...[bridge, drawChain(-1, 13).lines].flatMap((lines) => Object.values(lines)),
    ];

    for (const path of paths) expect(path).toMatch(/^(M-?\d+[ -]\d+(l-?\d+[ -]\d+)+)+$/);
  });

  it("is as wide as the paper, so that no screen ends in nothing", () => {
    const ends = fromPath(bridge.axis!).flatMap((line) => line.map(([x]) => x));

    expect(Math.max(...ends)).toBe(PAPER.width);
  });

  it("comes out the same every time", () => {
    expect(drawViaduct()).toEqual({ names, body, paints, bridge });
  });
});

describe("the paints", () => {
  const { paints } = drawViaduct();
  const [vault, beyond, stone] = [paints.vault, paints.beyond, paints.stone].map(fromPath);

  it("leave the arches open in the stone", () => {
    for (const bay of [0, 4, 9, 13]) {
      const middle = (bay + 0.5) * BAY;
      expect(contains(stone, at(middle, PARAPET.bottom))).toBe(true);
      expect(contains(stone, at(middle, 0))).toBe(false);
      expect(contains(vault, at(middle, 0))).toBe(true);
    }
  });

  it("show the land through the arches, but not in most of an arch, because the bridge is deep", () => {
    const paper = Array.from({ length: 240 * 40 }, (_, i): Point => [(i % 240) * 8 + 0.3, Math.floor(i / 240) * 8 + 0.3]);
    const [open, seen] = [vault, beyond].map((outlines) => paper.filter((point) => contains(outlines, point)));

    expect(seen.filter((point) => !contains(vault, point))).toEqual([]);
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.length).toBeLessThan(open.length / 2);
  });

  it("are nearly dry where the stone ends, so that nobody sees an edge", () => {
    const left = (PAINTED.to - endOf(stone)) / (PAINTED.to - PAINTED.from);

    expect(left).toBeGreaterThanOrEqual(0);
    expect(left).toBeLessThan(0.1);
  });
});

describe.each(Object.entries(drawViaduct().names))("the name on a %s", (_, name) => {
  const letters = fromPath(name.front);
  const [left, top, width] = name.box.split(" ").map((n) => Number(n) / 10);
  const scale = endOf(letters) / endOf(LETTERS.flatMap(fromPath));

  it("looks straight ahead: every letter is as it was drawn, only smaller or larger", () => {
    const drawn = LETTERS.flatMap(fromPath).map((outline) => [...outline, outline[0]]);

    expect(letters.map((outline) => outline.length)).toEqual(drawn.map((outline) => outline.length));
    for (const [i, [x, y]] of letters.flat().entries()) {
      const [drawnX, drawnY] = drawn.flat()[i];
      expect(Math.hypot(x - drawnX * scale, y - drawnY * scale)).toBeLessThan(0.2);
    }
  });

  it("has no lines on the letters themselves", () => {
    for (const line of [...fromPath(name.shade), ...fromPath(name.back)]) {
      for (let i = 1; i < line.length; i++) expect(contains(letters, between(line[i - 1], line[i], 0.5))).toBe(false);
    }
  });

  it("has a box that nothing sticks out of but the feet", () => {
    const lines = linesOf(name).flatMap(fromPath);

    expect(endOf(lines)).toBeLessThan(left + width);
    for (const [x, y] of lines.flat()) {
      expect(x).toBeGreaterThan(left);
      expect(y).toBeGreaterThan(top);
    }
  });
});

describe("drawBlocks", () => {
  const square = (from: number, to: number): Point[] => [[from, from], [to, from], [to, to], [from, to]];
  // Its bars are thinner than it is deep: what is behind them comes out at their other side.
  const ring = [square(0, 100), square(10, 90)];

  it("shows the back only where nothing is in front of it", () => {
    const lines = fromPath(drawBlocks([ring], 20, () => 1).back);
    const upright = lines.filter(([[x], [nextX]]) => x === nextX);
    const level = lines.filter(([[, y], [, nextY]]) => y === nextY);

    // The left side, and through the hole the right bar. Nothing of the left bar is seen in the hole.
    expect(upright.map(([[x]]) => x).sort((a, b) => a - b)).toEqual([-20, 70]);
    // The bottom, and through the hole the bar at the top. The left bar hides a part of that.
    const [top, bottom] = level.sort(([[, a]], [[, b]]) => a - b);
    expect([top[0][1], bottom[0][1], level.length]).toEqual([12, 102, 2]);
    expect(Math.min(...top.map(([x]) => x))).toBeCloseTo(10, 0);
  });

  it("draws the letter before in front of the next one", () => {
    const wall: Point[] = [[-15, -10], [-5, -10], [-5, 120], [-15, 120]];
    const { back } = drawBlocks([[wall], ring], 20, () => 1);

    expect(fromPath(back).flat().filter(([x]) => x === -20)).toEqual([]);
  });
});

describe("Viaduct", () => {
  it("gives the page its name, which nothing else does without a header", () => {
    render(<Viaduct />);

    expect(screen.getByRole("img", { name: "Arkenia" })).toBeVisible();
  });

  it("puts the bridge in front of the name", () => {
    const { container } = render(<Viaduct />);
    const { names, body } = drawViaduct();
    const drawn = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));

    for (const lines of Object.values(names).flatMap(linesOf)) {
      expect(drawn).toContain(lines);
      expect(drawn.indexOf(lines)).toBeLessThan(drawn.indexOf(body));
    }
  });

  // Each paint goes a little too far, and the next one covers that. The lines are drawn over all of them.
  it("paints from the back to the front, and under the lines", () => {
    const { container } = render(<Viaduct />);
    const { paints, bridge } = drawViaduct();
    const drawn = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));
    const order = [paints.vault, paints.beyond, paints.stone, paints.refuges, paints.land, bridge.near];
    const places = order.map((shape) => drawn.lastIndexOf(shape!));

    expect(places).not.toContain(-1);
    expect(places).toEqual([...places].sort((a, b) => a - b));
  });

  it("washes the letters last, because the lines at their sides end under them", () => {
    const { container } = render(<Viaduct />);
    const drawn = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));

    for (const { front, back, shade } of Object.values(drawViaduct().names)) {
      expect(drawn.indexOf(front)).toBeGreaterThan(drawn.indexOf(back));
      expect(drawn.indexOf(front)).toBeGreaterThan(drawn.indexOf(shade));
    }
  });

  it("has a wash for each name, because one of the two is always hidden and lends nothing", () => {
    const { container } = render(<Viaduct />);
    const washed = [...container.querySelectorAll("path[stroke]")];

    expect(washed.map((letters) => letters.getAttribute("d"))).toEqual(
      Object.values(drawViaduct().names).map(({ front }) => front),
    );
    for (const letters of washed) {
      const [, id] = letters.getAttribute("fill")!.match(/^url\(#(.+)\)$/)!;
      expect(letters).toHaveAttribute("stroke", `url(#${id})`);
      expect(letters.closest("svg")!.querySelector(`#${id}`)).toBe(container.querySelector(`#${id}`));
    }
  });

  it("has no colours but those of the theme", () => {
    const { container } = render(<Viaduct />);
    const lines = [...container.querySelectorAll("path:not([fill])")];
    // Not from the document: jsdom drops the colours that it does not know.
    const markup = renderToStaticMarkup(<Viaduct />);
    const stops = markup.match(/stop-color:[^;"]+/g)!;

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toHaveClass(/^(stroke-pen|fill-bg|fill-paint-)/);
    expect(stops.length).toBeGreaterThan(0);
    for (const stop of stops) expect(stop).toMatch(/^stop-color:hsl\(var\(--[\w-]+\)\)$/);
    // White is no colour here: it says where the brush has been.
    expect(markup.match(/(stroke|fill|color)[=:]"?\s*(#|rgb|hsl\(\d|black|white)[^"]*/g)).toEqual(['color="#fff', 'color="#fff']);
  });
});
