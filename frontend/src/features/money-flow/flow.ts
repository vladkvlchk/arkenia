import type { Cohort } from "@/entities/campaign";
import { sumTokens } from "@/shared/lib/format";

/** One round, or the oldest few of them together. */
export interface FlowRound {
  label: string;
  sent: number;
  returned: number;
  /** Not back yet. Never less than nothing: a round may return more than was sent. */
  atWork: number;
  tone: number;
}

export interface FlowNode {
  label: string;
  value: number;
  /** How dark it is, as the opacity of the ink. */
  tone: number;
  y: number;
  height: number;
}

export interface FlowRibbon {
  label: string;
  value: number;
  tone: number;
  /** Where its upper edge is, on the left and on the right. */
  from: number;
  to: number;
  height: number;
}

export interface Flow {
  /** Investors, pool, deployment, result. */
  columns: FlowNode[][];
  /** Those between the first two columns, between the next two, and so on. */
  ribbons: FlowRibbon[][];
}

/** With more rounds than this, the oldest ones are shown as one. */
const MAX_ROUNDS = 5;

/** Between two nodes of a column. */
const GAP = 14;

/** Rounds go from the full ink to a light grey, the newest being the lightest. */
const LIGHTEST = 0.34;
const TONE = { refundable: 0.18, node: 0.42, ribbon: 0.074 };

/** A ribbon is as much lighter than the node it comes from. */
const RIBBON = 0.22;

/**
 * The tone of a round, and which ones are shown together, depend on how many the campaign has had, `total`. So a
 * round looks the same whatever period is chosen.
 */
export function groupRounds(cohorts: Cohort[], total: number): FlowRound[] {
  const lastOld = total > MAX_ROUNDS ? total - MAX_ROUNDS + 1 : 0;
  const first = Math.max(lastOld, 1);
  const steps = Math.max(Math.min(total, MAX_ROUNDS) - 1, 1);

  const round = (of: Cohort[], label: string): FlowRound => ({
    label,
    sent: sumTokens(of.map((c) => c.totalShares)),
    returned: sumTokens(of.map((c) => c.returned)),
    atWork: sumTokens(of.map((c) => Math.max(c.totalShares - c.returned, 0))),
    tone: 1 - ((1 - LIGHTEST) * Math.max(of[0].index - first, 0)) / steps,
  });

  const old = cohorts.filter((c) => c.index <= lastOld);
  const oldest = old[0]?.index;
  return [
    ...(old.length > 1 ? [round(old, `Rounds ${oldest} to ${lastOld}`)] : old.map((c) => round([c], `Round ${c.index}`))),
    ...cohorts.filter((c) => c.index > lastOld).map((c) => round([c], `Round ${c.index}`)),
  ];
}

/** Where everything stands in a chart of this height. All columns have one scale and stand on the same line. */
export function layOut(rounds: FlowRound[], refundable: number, height: number): Flow {
  const node = (label: string, value: number, tone = TONE.node) => ({ label, value, tone, y: 0, height: 0, in: 0, out: 0 });
  type Node = ReturnType<typeof node>;

  const investors = rounds.map((r) => node(r.label, r.sent, r.tone));
  const waiting = node("Refundable", refundable, TONE.refundable);
  const sent = node("Sent to work", sumTokens(rounds.map((r) => r.sent)));
  const pool = node("Refundable", refundable);
  const deployed = rounds.map((r) => node(r.label, Math.max(r.sent, r.atWork + r.returned)));
  const atWork = node("At work", sumTokens(rounds.map((r) => r.atWork)));
  const returned = node("Profit returned", sumTokens(rounds.map((r) => r.returned)));

  const columns = [[...investors, waiting], [sent, pool], deployed, [atWork, returned]].map((nodes) =>
    nodes.filter((n) => n.value > 0)
  );
  const scale = Math.min(
    ...columns
      .filter((nodes) => nodes.length > 0)
      .map((nodes) => (height - GAP * (nodes.length - 1)) / nodes.reduce((sum, n) => sum + n.value, 0))
  );
  for (const nodes of columns) {
    let bottom = height;
    for (const n of [...nodes].reverse()) {
      n.height = n.value * scale;
      n.y = bottom - n.height;
      bottom = n.y - GAP;
    }
  }

  /** Ribbons lie one under the other at both nodes, in the order in which they are drawn. */
  function ribbon(from: Node, to: Node, value: number, label: string, tone = TONE.ribbon): FlowRibbon[] {
    if (value <= 0) return [];
    const thickness = value * scale;
    const drawn = { label, value, tone, from: from.y + from.out, to: to.y + to.in, height: thickness };
    from.out += thickness;
    to.in += thickness;
    return [drawn];
  }

  return {
    columns,
    ribbons: [
      [
        ...rounds.flatMap((r, i) => ribbon(investors[i], sent, r.sent, r.label, r.tone * RIBBON)),
        ...ribbon(waiting, pool, refundable, "Refundable"),
      ],
      rounds.flatMap((r, i) => ribbon(sent, deployed[i], r.sent, r.label)),
      rounds.flatMap((r, i) => [
        ...ribbon(deployed[i], atWork, r.atWork, `${r.label}, at work`),
        ...ribbon(deployed[i], returned, r.returned, `${r.label}, profit returned`),
      ]),
    ],
  };
}
