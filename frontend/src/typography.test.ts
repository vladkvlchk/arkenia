import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * The house rules for type. They are easy to break out of habit, and no other test would notice:
 * a label in small spaced capitals still says the right words.
 */
const RULES: { rule: string; broken: RegExp }[] = [
  { rule: "sets everything in the one sans and the one serif", broken: /font-mono|monospace|IBM.?Plex|Geist/i },
  { rule: "sets no label in capitals", broken: /(?<![\w-])uppercase(?![\w-])|text-transform|textTransform/ },
  { rule: "spaces no letters out", broken: /tracking-wide|tracking-\[0?\.\d|letter-?spacing[=:]\s*["'{]?0?\.\d/i },
  { rule: "puts no dots between words", broken: /\s[·•]\s|>\s*[·•]\s*<|&(middot|bull);/ },
];

const FRONTEND = join(__dirname, "..");

function sourcesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourcesIn(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

const lines = [...sourcesIn(__dirname), join(FRONTEND, "tailwind.config.ts")].flatMap((path) =>
  readFileSync(path, "utf8")
    .split("\n")
    .map((text, i) => ({ text, where: `${relative(FRONTEND, path)}:${i + 1}` }))
);

describe("the code of the app", () => {
  // A wrong folder would make every rule below pass.
  it("is what these tests read", () => {
    expect(lines.length).toBeGreaterThan(1000);
  });

  it.each(RULES)("$rule", ({ broken }) => {
    expect(lines.filter((line) => broken.test(line.text)).map((line) => `${line.where} ${line.text.trim()}`)).toEqual([]);
  });
});

describe("the rules", () => {
  it.each([
    [0, 'className="font-mono text-xs"'],
    [0, 'import { IBM_Plex_Mono } from "next/font/google";'],
    [0, "font-family: ui-monospace, monospace;"],
    [1, 'className="text-2xs uppercase"'],
    [1, "text-transform: uppercase;"],
    [2, 'className="tracking-[0.08em]"'],
    [2, 'className="tracking-wider"'],
    [2, "letter-spacing: .04em;"],
    [3, "{count} cohorts · {total}"],
    [3, "<span aria-hidden>·</span>"],
  ])("rule %i catches %s", (i, code) => {
    expect(code).toMatch(RULES[i].broken);
  });

  it.each([
    [1, "name[0].toUpperCase()"],
    [2, 'className="tracking-tight tracking-[-0.01em] tracking-normal"'],
    [2, "letter-spacing: -0.02em;"],
    [3, 'const initial = name[0] ?? "·";'],
  ])("rule %i allows %s", (i, code) => {
    expect(code).not.toMatch(RULES[i].broken);
  });
});
