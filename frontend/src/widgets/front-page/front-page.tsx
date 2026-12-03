import Image from "next/image";
import Link from "next/link";
import { Button, Container } from "@/shared/ui";
import { TOKEN_SYMBOL } from "@/shared/config";
import victory from "./victory.webp";
import styles from "./front-page.module.css";

/**
 * The first screen of the landing, set like a page of a magazine.
 *
 * The statue is the Winged Victory of Samothrace: an angel, in marble, which is what a campaign's owner
 * and this theme are called. The photo is by Gary Todd, CC0.
 */
export function FrontPage() {
  return (
    <section className={styles.front}>
      <Container>
        <div className={styles.page}>
          <div className={styles.columns}>
            <Image
              src={victory}
              width={1200}
              height={1508}
              alt="The Winged Victory of Samothrace"
              priority
              quality={82}
              sizes="(min-width: 1024px) 520px, 100vw"
              className={styles.figure}
            />

            <div className={styles.lead}>
              <span className={styles.wrap} aria-hidden />
              <h1 className={styles.title}>Pooled angel investing, refundable until deployed.</h1>
              <div className={styles.actions}>
                <Button size="lg" asChild>
                  <Link href="/campaigns">Explore campaigns</Link>
                </Button>
                <Button size="lg" variant="secondary" asChild>
                  <a href="#how-it-works">How it works</a>
                </Button>
              </div>
            </div>

            <div className={`${styles.text} ${styles.first}`}>
              <p>
                A campaign on Arkenia belongs to an angel, an investor who finds deals and puts money
                into them. Believers back the angel with{" "}
                <span className={styles.unit}>{TOKEN_SYMBOL}</span>. Their deposits wait in one shared
                pool, and anyone can take theirs back, 1:1, whenever they like. Nobody has to ask for
                permission, and the angel cannot say no.
              </p>
            </div>

            <div className={`${styles.text} ${styles.second}`}>
              <p>
                When the angel deploys capital, a cohort is minted. Every deposit gives up the same part of
                itself and gets shares of the cohort in return. What was not deployed stays in the pool,
                and stays refundable. Deployed money is at risk, and only deployed money.
              </p>
            </div>

            <div className={`${styles.text} ${styles.last}`}>
              <span className={styles.wrap} aria-hidden />
              <p>
                Returns go the same way back. The angel pays them to a cohort, the contract splits them by
                shares, and you claim yours at once or years later. If you would rather not wait, sell your
                shares on the premarket.
              </p>
              <p>
                All of it is counted onchain, to the last unit. You need not take anybody&apos;s word for
                it, ours included.
              </p>
            </div>
          </div>
        </div>
      </Container>
    </section>
  );
}
