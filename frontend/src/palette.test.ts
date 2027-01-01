import { describe, expect, it } from "vitest";
import { lines, readSource } from "@/test/sources";

/**
 * The palette is that of a picture, and an interface has to work in it. Whoever changes a colour of globals.css sees
 * here what can no longer be read, and which copies of the colour have to follow.
 */
type Theme = Record<string, string>;

/** The variables between the braces of a selector. */
function themeOf(selector: string): Theme {
  const css = readSource("src/globals.css");
  const start = css.indexOf(`\n  ${selector} {`);
  const block = css.slice(start, css.indexOf("\n  }", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): ([^;]+);/g)].map(([, name, value]) => [name, value]));
}

const day = themeOf(":root");
const night = themeOf(".dark");

/** Red, green and blue, each from 0 to 1. */
function colour(theme: Theme, name: string) {
  const [hue, saturation, lightness] = theme[name].split(" ").map((part, i) => parseFloat(part) / (i ? 100 : 30));
  const reach = saturation * Math.min(lightness, 1 - lightness);
  return [0, 8, 4].map((channel) => {
    const at = (channel + hue) % 12;
    return lightness - reach * Math.max(-1, Math.min(at - 3, 9 - at, 1));
  });
}

const hex = (theme: Theme, name: string) =>
  `#${colour(theme, name)
    .map((channel) => Math.round(channel * 255).toString(16).padStart(2, "0"))
    .join("")}`;

/** As WCAG counts it, from 1 to 21. */
function contrast(theme: Theme, one: string, other: string) {
  const [dark, bright] = [one, other]
    .map((name) => {
      const [r, g, b] = colour(theme, name).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    })
    .sort((a, b) => a - b);
  return (bright + 0.05) / (dark + 0.05);
}

/** Those of the pairs that do not reach `least`, each with what it has. */
const tooWeak = (theme: Theme, pairs: string[][], least: number) =>
  pairs
    .map(([one, other]) => [`${one} on ${other}`, contrast(theme, one, other)] as const)
    .filter(([, got]) => got < least)
    .map(([pair, got]) => `${pair}: ${got.toFixed(2)}`);

const every = (ones: string[], others: string[]) => ones.flatMap((one) => others.map((other) => [one, other]));

/** What is written in which colour, and on what. */
const TEXTS = [
  ...every(["ink", "ink-muted", "ink-subtle"], ["bg", "surface", "surface-2", "wash"]),
  ...every(["accent-on"], ["accent", "accent-hover", "quiet", "quiet-hover"]),
  ...["success", "warning", "danger"].flatMap((tone) => every([tone], ["bg", "surface", `${tone}-soft`])),
];

/** What one has to see to use the site: the edge of a field, a chosen tab, a tick, money. */
const MARKS = [
  ...every(["accent"], ["bg", "surface", "surface-2", "wash"]),
  ...every(["work"], ["bg", "surface"]),
  // They are of one hue, so only this tells them apart.
  ["work", "pool"],
];

describe.each(Object.entries({ day, night }))("the palette by %s", (_, theme) => {
  it("can be read", () => {
    expect(tooWeak(theme, TEXTS, 4.5)).toEqual([]);
  });

  it("shows what one works with", () => {
    expect(tooWeak(theme, MARKS, 3)).toEqual([]);
  });
});

describe("the colours", () => {
  // One that is not set again stays as light as it is by day.
  it("all have a value for the night", () => {
    expect(Object.keys(night)).toEqual(Object.keys(day));
  });

  // A misspelt variable is no error anywhere: the colour is just missing.
  it("are the only ones that the code asks for", () => {
    const asked = lines.flatMap(({ text, where }) =>
      [...text.matchAll(/hsl\(var\(--([\w-]+)\)|stopColour\("([\w-]+)"\)/g)].map(([, a, b]) => ({ name: a ?? b, where })),
    );

    expect(asked.length).toBeGreaterThan(50);
    expect(asked.filter(({ name }) => !(name in day))).toEqual([]);
  });

  // None of these can read a variable of the page.
  it.each([
    ["src/app/layout.tsx", "wash"],
    ["src/app/page.tsx", "sky"],
    ["src/app/icon.svg", "accent"],
    ["src/app/icon.svg", "accent-on"],
  ])("are the same in %s: %s", (path, name) => {
    const copy = readSource(path);

    expect(copy).toContain(hex(day, name));
    expect(copy).toContain(hex(night, name));
  });
});
