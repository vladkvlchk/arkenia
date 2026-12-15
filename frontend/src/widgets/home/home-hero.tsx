import Link from "next/link";
import { Button } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { IS_TESTNET, TOKEN_SYMBOL } from "@/shared/config";
import { HEADING, HomeContainer } from "./home-container";
import { MoneyChart } from "./money-chart";

/** Compact beside a mouse, tall enough for a thumb. */
const ACTION = "h-11 px-5 font-normal tracking-[-0.02em] sm:h-[34px] sm:px-3.5";

export function HomeHero() {
  return (
    <section>
      <HomeContainer className="grid items-center gap-y-14 pb-20 pt-14 sm:pt-20 lg:grid-cols-[580fr_594fr] lg:gap-x-[26px] lg:pb-32 lg:pt-[110px]">
        <div>
          <h1 className={HEADING}>Pooled angel investing, refundable until deployed.</h1>
          <p className="mt-6 max-w-[580px] text-lg leading-6 text-ink-muted">
            Deposit {TOKEN_SYMBOL} into a creator&apos;s pool. Refund 1:1 anytime until it&apos;s sent to work.
          </p>
          <div className="mt-[27px] flex flex-wrap gap-3">
            <Button asChild className={ACTION}>
              <Link href="/campaigns">Explore campaigns</Link>
            </Button>
            <Button asChild className={cn(ACTION, "bg-ink-subtle hover:bg-ink-muted")}>
              <a href="#how-it-works">How it works</a>
            </Button>
          </div>
          <a
            href={IS_TESTNET ? "/faucet" : "https://testnet.arkenia.xyz"}
            className="mt-[26px] inline-block border-b border-current text-xs leading-[18px] text-ink-subtle transition-colors duration-150 hover:text-ink"
          >
            {IS_TESTNET ? `New here? Get free ${TOKEN_SYMBOL}` : "New here? Try on testnet"}
          </a>
        </div>
        <MoneyChart />
      </HomeContainer>
    </section>
  );
}
