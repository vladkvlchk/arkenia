import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { at, BAY, groundAt, PARAPET, VANISHING } from "./bridge";
import { drawViaduct, PAPER } from "./drawing";
import { LETTERS } from "./letters";
import { fromPath, type Point } from "./strokes";
import { Viaduct } from "./viaduct";

/** The axes of the piers, from the one at the left edge of the paper to the last one that is marked. */
const AXES = Array.from({ length: 64 }, (_, pier) => pier * BAY);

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
  const { over, body, bridge } = drawViaduct();

  it("has lines for every pen, and no broken ones", () => {
    const above = Object.values(over).flatMap(({ chain, name }) => [...Object.values(chain), ...Object.values(name)]);

    for (const path of [body, ...Object.values(bridge), ...above]) {
      expect(path).toMatch(/^(M-?\d+[ -]\d+(l-?\d+[ -]\d+)+)+$/);
    }
  });

  it("is as wide as the paper, so that no screen ends in nothing", () => {
    expect(rightOf(bridge.axis)).toBe(PAPER.width);
  });

  it("comes out the same every time", () => {
    expect(drawViaduct()).toEqual({ over, body, bridge });
  });
});

describe("the name", () => {
  const { wide, narrow } = drawViaduct().over;

  it("fits the smallest screen that it is made for", () => {
    expect(rightOf(wide.name.front)).toBeLessThan(1024);
    // On a phone the drawing is 59 units high for every 100 of its width.
    expect(rightOf(narrow.name.front)).toBeLessThan((100 / 59) * PAPER.height);
  });

  it("stands on the bridge with every letter, a little lower than the parapet", () => {
    for (const { name } of [wide, narrow]) {
      const outlines = fromPath(name.front);
      for (const letter of LETTERS) {
        const heights = outlines.splice(0, fromPath(letter).length).flat().map(overParapet);
        const hidden = -Math.min(...heights) / (Math.max(...heights) - Math.min(...heights));

        expect(hidden).toBeGreaterThan(0.1);
        expect(hidden).toBeLessThan(0.3);
      }
    }
  });
});

describe("Viaduct", () => {
  it("gives the page its name, which nothing else does without a header", () => {
    render(<Viaduct />);

    expect(screen.getByRole("img", { name: "Arkenia" })).toBeVisible();
  });

  it("puts the bridge in front of the name", () => {
    const { container } = render(<Viaduct />);
    const { over, body } = drawViaduct();
    const drawn = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));

    for (const { name } of Object.values(over)) {
      for (const lines of Object.values(name)) {
        expect(drawn).toContain(lines);
        expect(drawn.indexOf(lines)).toBeLessThan(drawn.indexOf(body));
      }
    }
  });

  it("has no colours but those of the theme", () => {
    const { container } = render(<Viaduct />);
    const paths = [...container.querySelectorAll("path")];

    expect(paths.length).toBeGreaterThan(0);
    for (const path of paths) expect(path).toHaveClass(/^(stroke-ink|fill-bg)/);
    expect(container.innerHTML).not.toMatch(/(stroke|fill|color)[=:]"?\s*(#|rgb|hsl|black|white)/);
  });
});

const rightOf = (path = "") => Math.max(...fromPath(path).flat().map(([x]) => x));

/** How far over the parapet a point is on the paper. */
function overParapet([x, y]: Point) {
  let [near, far] = [0, 24 * BAY];
  while (far - near > 0.01) {
    const middle = (near + far) / 2;
    if (at(middle, PARAPET.top)[0] < x) near = middle;
    else far = middle;
  }
  return at(near, PARAPET.top)[1] - y;
}
