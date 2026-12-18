import type { Metadata, Viewport } from "next";
import { Baskervville, Hanken_Grotesk } from "next/font/google";
import { Providers } from "@/components/Providers";
import { WalletProvider } from "@/shared/lib/mock-wallet";
import { ToastProvider } from "@/shared/ui";
import { SiteHeader, SiteFooter, TestnetBanner } from "@/widgets";
import { SiteFrame } from "./site-frame";
import { DetailsSync } from "@/features/details/details-sync";
import "@/globals.css";

// Serif: wordmark and editorial headlines (h1/h2 via globals.css).
const baskervville = Baskervville({
  subsets: ["latin"],
  weight: "400",
  variable: "--font-serif",
});

// Everything else, figures too: its digits are all of one width, so they line up in columns.
const hanken = Hanken_Grotesk({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-sans",
});

export const metadata: Metadata = {
  title: {
    default: "Arkenia — onchain fundraising",
    template: "%s — Arkenia",
  },
  description:
    "Pooled angel investing: back a campaign with a fully refundable pool. Deployed capital becomes cohort shares — claim returns or trade them on the premarket.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f6f1" },
    { media: "(prefers-color-scheme: dark)", color: "#121211" },
  ],
};

// Applies the stored (or system) theme before first paint to avoid a flash.
const themeInitScript = `(function(){try{var m=localStorage.getItem("arkenia:theme")||"system";var d=m==="dark"||(m!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${baskervville.variable} ${hanken.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>
          <WalletProvider>
            <ToastProvider>
              <div className="flex min-h-screen flex-col">
                <TestnetBanner />
                <DetailsSync />
                <SiteFrame header={<SiteHeader />} footer={<SiteFooter />}>
                  {children}
                </SiteFrame>
              </div>
            </ToastProvider>
          </WalletProvider>
        </Providers>
      </body>
    </html>
  );
}
