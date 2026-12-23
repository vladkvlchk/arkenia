import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/** Without the names of our own sizes it takes `text-lead` for a colour, and drops the real one beside it. */
const twMerge = extendTailwindMerge({
  extend: { theme: { text: ["title", "section", "lead", "heading", "large", "tab", "meta"], shadow: ["card", "soft"] } },
});

/** Merge Tailwind classes; later classes win on conflicts (safe `className` overrides). */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
