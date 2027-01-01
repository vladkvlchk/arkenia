import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";

const PAGES = readdirSync(__dirname, { recursive: true, encoding: "utf8" }).filter((path) => /(^|\/)page\.tsx$/.test(path));

/** A page that runs in the browser cannot have a title. The layout beside it has it then. */
const hasTitle = (page: string) =>
  [page, join(dirname(page), "layout.tsx")]
    .map((path) => join(__dirname, path))
    .filter(existsSync)
    .some((path) => /export (const metadata|(async )?function generateMetadata)\b/.test(readFileSync(path, "utf8")));

// Tabs, the history of the browser and the previews of links all look the same without.
describe("the pages of the app", () => {
  it.each(PAGES.map((page) => [page]))("have a title of their own (%s)", (page) => {
    expect(hasTitle(page)).toBe(true);
  });
});
