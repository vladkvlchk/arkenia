import { describe, expect, it } from "vitest";
import { cut, fromPath, gap, straighten, toPath, type Point } from "./strokes";

const SQUARE: Point[] = [
  [0, 0],
  [10, 0],
  [10, 10],
  [0, 10],
];

describe("cut", () => {
  const across: Point[] = [
    [-5, 5],
    [15, 5],
  ];

  it("leaves what is inside an outline", () => {
    expect(cut(across, "inside", [SQUARE])).toEqual([[[0, 5], [10, 5]]]);
  });

  it("leaves what is outside of it, which can be in two parts", () => {
    expect(cut(across, "outside", [SQUARE])).toEqual([
      [[-5, 5], [0, 5]],
      [[10, 5], [15, 5]],
    ]);
  });

  it("takes an outline within another one for a hole", () => {
    const hole: Point[] = [[4, 4], [6, 4], [6, 6], [4, 6]];

    expect(cut(across, "outside", [SQUARE, hole])).toEqual([
      [[-5, 5], [0, 5]],
      [[4, 5], [6, 5]],
      [[10, 5], [15, 5]],
    ]);
  });

  it("does not break a stroke where it bends", () => {
    const bent: Point[] = [[2, 2], [5, 8], [8, 2]];

    expect(cut(bent, "inside", [SQUARE])).toEqual([bent]);
  });

  it("begins again where a stroke comes back", () => {
    const outAndBack: Point[] = [[5, 5], [20, 5], [20, 8], [5, 8]];

    expect(cut(outAndBack, "inside", [SQUARE])).toEqual([
      [[5, 5], [10, 5]],
      [[10, 8], [5, 8]],
    ]);
  });

  it("leaves all of a stroke when nothing stands in front of it", () => {
    expect(cut(across, "outside", [])).toEqual([across]);
  });
});

describe("gap", () => {
  it("is the distance between two lines, however far along each other they are", () => {
    expect(gap([[0, 0], [10, 0]], [[0, 3], [10, 3]])).toBe(3);
    expect(gap([[0, 0], [10, 0]], [[40, 3], [44, 3]])).toBe(3);
  });
});

describe("straighten", () => {
  it("leaves out the points at which a stroke does not bend", () => {
    const stroke: Point[] = [[0, 0], [1, 1], [2, 2], [3, 2], [4, 2]];

    expect(straighten(stroke)).toEqual([[0, 0], [2, 2], [4, 2]]);
  });

  it("leaves a single point as it is", () => {
    expect(straighten([[1, 2]])).toEqual([[1, 2]]);
  });
});

describe("toPath", () => {
  it("counts in tenths, and every point from the one before", () => {
    expect(toPath([[[1, 2], [1.26, -0.5], [4, 0]], [[0, 0], [3, 4]]])).toBe("M10 20l3-25l27 5M0 0l30 40");
  });
});

describe("fromPath", () => {
  it("reads what toPath has written", () => {
    const strokes: Point[][] = [[[1, 2], [1.3, -0.5], [4, 0]], [[0, 0], [3, 4]]];

    expect(fromPath(toPath(strokes))).toEqual(strokes);
  });
});
