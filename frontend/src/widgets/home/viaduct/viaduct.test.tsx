import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { at, BAY, groundAt, PARAPET, SKYLINE, VANISHING } from "./bridge";
import { drawChain, drawViaduct, PAPER } from "./drawing";
import { LETTERS } from "./letters";
import { between, contains, fromPath } from "./strokes";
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
  const { name, body, bridge } = drawViaduct();

  it("has lines for every pen, and no broken ones", () => {
    const paths = [body, ...[name, bridge, drawChain(-1, 8).lines].flatMap((lines) => Object.values(lines))];

    for (const path of paths) expect(path).toMatch(/^(M-?\d+[ -]\d+(l-?\d+[ -]\d+)+)+$/);
  });

  it("is as wide as the paper, so that no screen ends in nothing", () => {
    const ends = fromPath(bridge.axis!).flatMap((line) => line.map(([x]) => x));

    expect(Math.max(...ends)).toBe(PAPER.width);
  });

  it("comes out the same every time", () => {
    expect(drawViaduct()).toEqual({ name, body, bridge });
  });
});

describe("the name", () => {
  const { front, back, shade } = drawViaduct().name;

  it("looks straight ahead: the letters stand on one line, and none is smaller than it was drawn", () => {
    const outlines = fromPath(front);

    for (const letter of LETTERS) {
      const seen = outlines.splice(0, fromPath(letter).length);
      expect(seen).toEqual(fromPath(letter).map((outline) => [...outline, outline[0]]));
      expect(Math.max(...seen.flat().map(([, y]) => y))).toBeCloseTo(0, -1);
    }
  });

  it("is empty inside", () => {
    const letters = LETTERS.flatMap(fromPath);

    for (const line of [...fromPath(shade), ...fromPath(back)]) {
      for (let i = 1; i < line.length; i++) expect(contains(letters, between(line[i - 1], line[i], 0.5))).toBe(false);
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
    const { name, body } = drawViaduct();
    const drawn = [...container.querySelectorAll("path")].map((path) => path.getAttribute("d"));

    for (const lines of Object.values(name)) {
      expect(drawn).toContain(lines);
      expect(drawn.indexOf(lines)).toBeLessThan(drawn.indexOf(body));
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
