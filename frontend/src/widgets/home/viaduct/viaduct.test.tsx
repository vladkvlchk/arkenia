import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { at, BAY, groundAt, PARAPET, VANISHING } from "./bridge";
import { drawViaduct, PAPER } from "./drawing";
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
  it("has lines for every pen, and no broken ones", () => {
    for (const line of Object.values(drawViaduct().lines)) expect(line).toMatch(/^(M-?\d+[ -]\d+(l-?\d+[ -]\d+)+)+$/);
  });

  it("is as wide as the paper, so that no screen ends in nothing", () => {
    const { axis } = drawViaduct().lines;

    const ends = [...axis.matchAll(/M(-?\d+)[ -]\d+l(-?\d+)/g)].map(([, from, step]) => Number(from) + Number(step));
    expect(Math.max(...ends)).toBe(PAPER.width * 10);
  });

  it("comes out the same every time", () => {
    expect(drawViaduct()).toEqual(drawViaduct());
  });
});

describe("Viaduct", () => {
  it("gives the page its name, which nothing else does without a header", () => {
    render(<Viaduct />);

    expect(screen.getByText("Arkenia")).toBeVisible();
  });

  it("is only a picture for a screen reader", () => {
    const { container } = render(<Viaduct />);

    for (const sheet of container.querySelectorAll("svg")) expect(sheet.closest("[aria-hidden]")).not.toBeNull();
  });

  it("has no colours but those of the theme", () => {
    const { container } = render(<Viaduct />);
    const lines = [...container.querySelectorAll("path")];

    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(line).toHaveClass(/^stroke-ink/);
    expect(container.innerHTML).not.toMatch(/(stroke|fill|color)[=:]"?\s*(#|rgb|hsl|black|white)/);
  });
});
