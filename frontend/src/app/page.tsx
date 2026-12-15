import Link from "next/link";
import { Badge, Button, Card, Container } from "@/shared/ui";
import { IS_TESTNET, TOKEN_SYMBOL } from "@/shared/config";
import { FeaturedCampaigns } from "@/widgets/featured-campaigns/featured-campaigns";
import { FrontPage } from "@/widgets/front-page/front-page";

/**
 * Each step with the same 10 000 going through it: real arithmetic, so it can be checked by hand.
 * The spaces inside the numbers do not break.
 */
const STEPS = [
  {
    title: "Deposit",
    body: `Put ${TOKEN_SYMBOL} into a campaign's shared pool. Until it is deployed, refund 1:1 whenever you want.`,
    example: "Say you deposit 10\u00a0000. The pool holds 100\u00a0000, so your part is 10%.",
    amount: `10\u00a0000.00 ${TOKEN_SYMBOL}`,
  },
  {
    title: "Cohorts",
    body: "When the creator deploys capital, a cohort is minted and your pool balance converts pro-rata into its shares.",
    example: "The creator deploys 60\u00a0000 as cohort 4. Your other 4\u00a0000 stay refundable.",
    amount: "6\u00a0000 shares",
  },
  {
    title: "Returns",
    body: "The creator returns profit to cohorts. Your share is claimable immediately, accounted onchain, to the unit.",
    example: "The creator returns 18\u00a0000 to cohort 4. You hold a tenth of its shares.",
    amount: `+1\u00a0800.00 ${TOKEN_SYMBOL}`,
    gain: true,
  },
  {
    title: "Premarket",
    body: "Cohort shares trade on a per-cohort order book, so you can exit or increase a position before returns land.",
    example: "You claim your part, or sell your shares to somebody who would rather wait.",
    amount: "bid 1.02, ask 1.045",
  },
];

const HEADING = "text-balance text-3xl leading-tight text-ink sm:text-4xl";

export default function LandingPage() {
  return (
    <>
      <FrontPage />

      <section id="how-it-works" className="scroll-mt-4">
        <Container className="py-16 sm:py-24">
          <h2 className={HEADING}>One pool, many cohorts, honest exits.</h2>
          <ol className="mt-10 sm:mt-14">
            {STEPS.map((step, i) => (
              <li
                key={step.title}
                className="grid gap-x-8 gap-y-3 border-t border-line py-6 last:border-b md:grid-cols-[1.1fr_2fr_2fr_auto] md:items-baseline lg:gap-x-12"
              >
                <h3 className="font-serif text-xl text-ink">
                  <span className="mr-3 text-ink-faint">{i + 1}</span>
                  {step.title}
                </h3>
                <p className="text-[15px] leading-6 text-ink">{step.body}</p>
                <p className="text-[15px] leading-6 text-ink-muted">{step.example}</p>
                <p
                  className={`text-[15px] leading-6 md:min-w-[9.5rem] md:text-right ${step.gain ? "text-success" : "text-ink"}`}
                >
                  {step.amount}
                </p>
              </li>
            ))}
          </ol>
        </Container>
      </section>

      <section>
        <Container className="pb-16 sm:pb-24">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className={HEADING}>Open now</h2>
            <Link
              href="/campaigns"
              className="text-[15px] font-medium text-ink underline decoration-line-strong underline-offset-4 transition-colors duration-150 hover:decoration-ink"
            >
              View all
            </Link>
          </div>
          <FeaturedCampaigns />
        </Container>
      </section>

      {IS_TESTNET && (
        <section>
          <Container className="pb-4">
            <Card className="flex flex-col items-start gap-5 p-8 sm:flex-row sm:items-center sm:justify-between sm:p-10">
              <div>
                <div className="flex items-center gap-3">
                  <h2 className="text-2xl text-ink">Try it with play money.</h2>
                  <Badge variant="warning">Testnet</Badge>
                </div>
                <p className="mt-2 max-w-[52ch] text-[15px] leading-6 text-ink-muted">
                  This deployment runs on Base Sepolia with faucet {TOKEN_SYMBOL}. Same contracts,
                  same mechanics, zero value at stake.
                </p>
              </div>
              <div className="flex shrink-0 gap-3">
                <Button variant="secondary" asChild>
                  <Link href="/faucet">Get {TOKEN_SYMBOL}</Link>
                </Button>
                <Button asChild>
                  <Link href="/campaigns">Start exploring</Link>
                </Button>
              </div>
            </Card>
          </Container>
        </section>
      )}
    </>
  );
}
