import Link from "next/link";
import { Container, LogoMark } from "@/shared/ui";
import { ArrowUpRight } from "@/shared/ui/icons";
import { ThemeSwitcher } from "@/shared/ui/theme-switcher";
import { FACTORY_ADDRESS, IS_TESTNET, MAINNET_URL, TESTNET_URL, explorerAddressUrl } from "@/shared/config";

const REPOSITORY = "https://github.com/vladkvlchk/arkenia";

const COLUMNS: { title: string; links: { label: string; href: string; external?: boolean }[] }[] = [
  {
    title: "Product",
    links: [
      { label: "Campaigns", href: "/campaigns" },
      { label: "How it works", href: "/#how-it-works" },
      { label: "Create campaign", href: "/create" },
      { label: "My profile", href: "/profile/me" },
    ],
  },
  {
    title: "Company",
    links: [
      { label: "Careers", href: "/careers" },
      { label: "Design system", href: "/design" },
    ],
  },
  {
    title: "Resources",
    links: [
      ...(IS_TESTNET ? [{ label: "Get test USDC", href: "/faucet" }] : []),
      { label: "Contracts", href: explorerAddressUrl(FACTORY_ADDRESS), external: true },
      IS_TESTNET
        ? { label: "Mainnet", href: MAINNET_URL, external: true }
        : { label: "Testnet", href: TESTNET_URL, external: true },
    ],
  },
  {
    title: "Social",
    links: [{ label: "GitHub", href: REPOSITORY, external: true }],
  },
];

const LINK = "text-sm leading-5 text-ink-muted transition-colors duration-150 hover:text-ink";

export function SiteFooter() {
  return (
    <footer>
      <Container className="pb-5 pt-16">
        <div className="grid grid-cols-2 gap-x-6 gap-y-10 px-2 sm:grid-cols-4 lg:grid-cols-[514fr_183.5fr_183.5fr_183.5fr_119.5fr] lg:gap-x-0">
          <div className="col-span-full lg:col-span-1">
            <LogoMark className="text-ink" />
            <p className="mt-4 max-w-[320px] text-sm leading-[19px] text-ink-muted">
              Pooled angel investing with refundable deposits and tradeable cohort shares.
            </p>
          </div>
          {COLUMNS.map(({ title, links }) => (
            <div key={title}>
              <h3 className="text-sm font-medium leading-5 text-ink">{title}</h3>
              <ul className="mt-4 space-y-3">
                {links.map(({ label, href, external }) => (
                  <li key={label} className="flex">
                    {external ? (
                      <a href={href} target="_blank" rel="noreferrer" className={`${LINK} inline-flex items-center gap-1`}>
                        {label}
                        <ArrowUpRight className="h-3 w-3" />
                      </a>
                    ) : (
                      <Link href={href} className={LINK}>
                        {label}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mx-2 mt-10 flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-line-strong pt-5 text-xs leading-5 text-ink-muted">
          <p>
            <span className="mr-3">© {new Date().getFullYear()} Arkenia</span>
            {IS_TESTNET
              ? "Testnet preview. No real funds are involved."
              : "Unaudited contracts. Deposit at your own risk."}
          </p>
          <ThemeSwitcher />
        </div>
      </Container>
    </footer>
  );
}
