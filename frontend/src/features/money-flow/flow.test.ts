import { describe, expect, it } from "vitest";
import type { Cohort } from "@/entities/campaign";
import { groupRounds, layOut } from "./flow";

/**
 * The chart is an account of where the money is: whatever goes into a column has to come out of it, and nothing
 * may be drawn that has not happened. A mistake here does not look like one, it looks like a chart.
 */
const HEIGHT = 300;

const round = (index: number, totalShares: number, returned = 0): Cohort => ({
  campaignAddress: "0xcE9ce282137528c916A15Ad5542403bfF51845ca",
  index,
  formedAt: "",
  totalShares,
  returned,
  yourShares: 0,
  yourClaimable: 0,
});

const upTo = (count: number) => Array.from({ length: count }, (_, i) => round(i + 1, 100 * (i + 1), 10));
const values = (nodes: { label: string; value: number }[]) => nodes.map((n) => [n.label, n.value]);
const total = (nodes: { value: number }[]) => nodes.reduce((sum, n) => sum + n.value, 0);

describe("groupRounds", () => {
  it("keeps up to five rounds apart", () => {
    expect(groupRounds(upTo(5), 5).map((r) => r.label)).toEqual(["Round 1", "Round 2", "Round 3", "Round 4", "Round 5"]);
  });

  it("shows the oldest of more as one, with all their money", () => {
    const [old, ...rest] = groupRounds(upTo(7), 7);

    expect(old).toMatchObject({ label: "Rounds 1 to 3", sent: 600, returned: 30, atWork: 570 });
    expect(rest.map((r) => r.label)).toEqual(["Round 4", "Round 5", "Round 6", "Round 7"]);
  });

  it("names what a chosen period leaves of the oldest", () => {
    const [, second, ...later] = upTo(7);

    expect(groupRounds([second, ...later], 7)[0].label).toBe("Rounds 2 to 3");
    expect(groupRounds(later, 7)[0].label).toBe("Round 3");
  });

  // Somebody who changes the period is looking for the same round again.
  it("keeps the tone of a round whatever else is shown", () => {
    const all = upTo(4);
    const tones = Object.fromEntries(groupRounds(all, 4).map((r) => [r.label, r.tone]));

    for (const { label, tone } of groupRounds(all.slice(2), 4)) expect(tone).toBe(tones[label]);
    expect(tones["Round 1"]).toBe(1);
    expect(tones["Round 4"]).toBeCloseTo(0.34);
  });

  // One round has brought more than it took, another less. The first has nothing at work, and lends the second none.
  it("counts no round as less than nothing at work", () => {
    expect(groupRounds([round(1, 100, 150), round(2, 100, 20)], 2).map((r) => r.atWork)).toEqual([0, 80]);
  });
});

describe("layOut", () => {
  const rounds = groupRounds([round(1, 5000, 1200), round(2, 3000, 300)], 2);
  const flow = layOut(rounds, 2000, HEIGHT);

  it("tells where the money came from, where it went, and what became of it", () => {
    expect(flow.columns.map(values)).toEqual([
      [["Round 1", 5000], ["Round 2", 3000], ["Refundable", 2000]],
      [["Sent to work", 8000], ["Refundable", 2000]],
      [["Round 1", 5000], ["Round 2", 3000]],
      [["At work", 6500], ["Profit returned", 1500]],
    ]);
  });

  it("brings into every node as much as goes out of it", () => {
    const [investors, pool, deployed, result] = flow.columns;
    const [first, second, third] = flow.ribbons;

    expect(total(first)).toBe(total(investors));
    expect(total(first)).toBe(total(pool));
    expect(total(second)).toBe(pool[0].value);
    expect(total(second)).toBe(total(deployed));
    expect(total(third)).toBe(total(result));
  });

  it("stays inside, and lets no two nodes touch", () => {
    for (const nodes of flow.columns) {
      expect(nodes[0].y).toBeGreaterThanOrEqual(-1e-9);
      nodes.forEach((n, i) => {
        const next = nodes[i + 1];
        expect(n.y + n.height).toBeLessThanOrEqual((next?.y ?? HEIGHT) + 1e-9);
      });
    }
  });

  it("draws equal amounts equally thick, in every column", () => {
    const thickness = [...flow.columns.flat(), ...flow.ribbons.flat()].map((part) => part.height / part.value);

    for (const t of thickness) expect(t).toBeCloseTo(thickness[0]);
  });

  // Profit may be more than was ever sent. The round it comes from is then as tall as what leaves it.
  it("has room for a round that has brought more than it took", () => {
    const { columns } = layOut(groupRounds([round(1, 100, 150)], 1), 0, HEIGHT);

    expect(values(columns[2])).toEqual([["Round 1", 150]]);
    expect(values(columns[3])).toEqual([["Profit returned", 150]]);
    expect(columns[2][0].height).toBeLessThanOrEqual(HEIGHT);
  });

  it("draws nothing for what is not there", () => {
    const { columns, ribbons } = layOut([], 500, HEIGHT);
    expect(columns.map(values)).toEqual([[["Refundable", 500]], [["Refundable", 500]], [], []]);
    expect(ribbons.map((r) => r.length)).toEqual([1, 0, 0]);

    expect(layOut([], 0, HEIGHT).columns.flat()).toEqual([]);
  });
});
