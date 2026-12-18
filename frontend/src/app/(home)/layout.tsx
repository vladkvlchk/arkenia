import type { Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { cn } from "@/shared/lib/cn";
import { HomeFooter, HomeHeader } from "@/widgets/home";
import styles from "./home.module.css";

// The landing is set in its own pair. Both take the places of the fonts in the root layout, so every
// component inside of it follows.
const sourceSerif = Source_Serif_4({ subsets: ["latin"], axes: ["opsz"], variable: "--font-serif" });
const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

/** The colour of the browser around the page: --bg of home.module.css. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f2f2f2" },
    { media: "(prefers-color-scheme: dark)", color: "#272727" },
  ],
};

export default function HomeLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={cn(sourceSerif.variable, inter.variable, styles.home, "flex-1 bg-bg font-sans proportional-nums text-ink")}>
      <HomeHeader />
      <main>{children}</main>
      <HomeFooter />
    </div>
  );
}
