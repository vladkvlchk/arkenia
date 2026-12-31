import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const FRONTEND = join(__dirname, "../..");

function sourcesIn(folder: string): string[] {
  return readdirSync(folder, { withFileTypes: true }).flatMap((entry) => {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) return sourcesIn(path);
    return /\.(tsx?|css)$/.test(entry.name) && !/\.test\.tsx?$/.test(entry.name) ? [path] : [];
  });
}

export const readSource = (path: string) => readFileSync(join(FRONTEND, path), "utf8");

/** Every line of the app, for the rules that no other test would see broken. */
export const lines = [...sourcesIn(join(FRONTEND, "src")), join(FRONTEND, "tailwind.config.ts")].flatMap((path) =>
  readFileSync(path, "utf8")
    .split("\n")
    .map((text, i) => ({ text, where: `${relative(FRONTEND, path)}:${i + 1}` }))
);
