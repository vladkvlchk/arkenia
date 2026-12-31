import type { Metadata, Viewport } from "next";
import { Inter, Source_Serif_4 } from "next/font/google";
import { Providers } from "@/components/Providers";
import { WalletProvider } from "@/shared/lib/mock-wallet";
import { ToastProvider } from "@/shared/ui";
import { SiteHeader, SiteFooter, TestnetChecklist } from "@/widgets";
import { DetailsSync } from "@/features/details/details-sync";
import "@/globals.css";

// Headlines, the titles of sections and windows (h1/h2 via globals.css).
const sourceSerif = Source_Serif_4({ subsets: ["latin"], axes: ["opsz"], variable: "--font-serif" });

// Everything else, figures too.
const inter = Inter({ subsets: ["latin"], variable: "--font-sans" });

export const metadata: Metadata = {
  title: {
    default: "Arkenia — onchain fundraising",
    template: "%s — Arkenia",
  },
  description:
    "Pooled angel investing: back a campaign with a fully refundable pool. Money sent to work becomes round shares. Claim the profit or trade them on the premarket.",
};

/** The colour of the browser around the page: --wash of globals.css, the sky that every page but the landing begins with. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#bedbe9" },
    { media: "(prefers-color-scheme: dark)", color: "#193449" },
  ],
};

// Applies the stored (or system) theme before first paint to avoid a flash.
const themeInitScript = `(function(){try{var m=localStorage.getItem("arkenia:theme")||"system";var d=m==="dark"||(m!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.classList.toggle("dark",d)}catch(e){}})()`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${sourceSerif.variable} ${inter.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body>
        <Providers>
          <WalletProvider>
            <ToastProvider>
              {/* Isolated, because the sky of the header lies behind everything else in here. */}
              <div className="isolate flex min-h-screen flex-col">
                <DetailsSync />
                <SiteHeader />
                <main className="flex-1">{children}</main>
                <SiteFooter />
              </div>
              <TestnetChecklist />
            </ToastProvider>
          </WalletProvider>
        </Providers>
      </body>
    </html>
  );
}
