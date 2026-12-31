import type { Viewport } from "next";
import { HomeHero, HowItWorks, OpenCampaigns, StartCampaign, Viaduct } from "@/widgets/home";

/** The browser takes the colour of the picture that the page begins with: --sky of globals.css. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#8dbcd5" },
    { media: "(prefers-color-scheme: dark)", color: "#163f5e" },
  ],
};

export default function HomePage() {
  return (
    <>
      <Viaduct />
      <HomeHero />
      <HowItWorks />
      <OpenCampaigns />
      <StartCampaign />
    </>
  );
}
