import type { Metadata } from "next";

/** Samples, for those who work on the site. */
export const metadata: Metadata = { title: "Design", robots: { index: false } };

export default function DesignLayout({ children }: { children: React.ReactNode }) {
  return children;
}
