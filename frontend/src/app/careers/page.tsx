import type { Metadata } from "next";
import { Button, Card, Page, PageTitle, Section } from "@/shared/ui";
import { ArrowUpRight } from "@/shared/ui/icons";

export const metadata: Metadata = {
  title: "Careers",
  description: "Open roles at Arkenia. Every role appears here — there is no hidden pipeline.",
};

interface OpenRole {
  slug: string;
  title: string;
  team: string;
  location: string;
  /** ISO date the role was published. */
  posted: string;
}

/** Publish roles here when hiring begins — the page lists them. */
const OPEN_ROLES: OpenRole[] = [];

const CONTACT = "hello@arkenia.xyz";

const PRINCIPLES: { title: string; body: string }[] = [
  {
    title: "Small on purpose",
    body: "More people means more coordination, not more care. We add a person when the work demands another pair of hands — never to look bigger.",
  },
  {
    title: "Everything on the ledger",
    body: "The product moves other people's money, so the defaults are honesty: public contracts, refundable deposits, no fine print. Hiring works the same way — a role is on this page, or it does not exist.",
  },
  {
    title: "Slow is a feature",
    body: "We ship carefully and read everything twice. If that sounds tedious, we are not your team. If it sounds like respect, we would like to hear from you.",
  },
];

export default function CareersPage() {
  return (
    <Page>
      <PageTitle>Few hands, careful work.</PageTitle>
      <p className="mt-5 max-w-[640px] text-[17px] leading-[27px] text-ink-muted">
        Arkenia is built by a deliberately small team. Every open role is published on this page the day it exists —
        dated, scoped, and honest about the work.
      </p>

      <div className="mt-14 max-w-[792px] space-y-14">
        <Section title="Open roles">
          <Card className="border border-line">
            {OPEN_ROLES.length === 0 ? (
              <div className="p-5 sm:p-6">
                <p className="text-base leading-[25px] text-ink">Nothing is open right now.</p>
                <p className="mt-1 max-w-[56ch] text-sm leading-[22px] text-ink-subtle">
                  We hire rarely and announce it here first. No evergreen postings, no talent pools — an empty page means
                  exactly what it says.
                </p>
              </div>
            ) : (
              <ul className="divide-y divide-line">
                {OPEN_ROLES.map((role) => (
                  <li key={role.slug}>
                    <a
                      href={`mailto:${CONTACT}?subject=${encodeURIComponent(`Role: ${role.title}`)}`}
                      className="flex items-center justify-between gap-4 px-5 py-4 text-ink transition-colors duration-150 hover:text-ink-subtle sm:px-6"
                    >
                      <span className="min-w-0">
                        <span className="block text-base leading-[25px]">{role.title}</span>
                        <span className="block text-sm text-ink-subtle">
                          {role.team}, {role.location}
                        </span>
                      </span>
                      <span className="shrink-0 text-sm text-ink-subtle">{role.posted}</span>
                    </a>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
            <Button asChild>
              <a href={`mailto:${CONTACT}?subject=${encodeURIComponent("Introduction")}`}>
                Introduce yourself
                <ArrowUpRight className="h-3.5 w-3.5" />
              </a>
            </Button>
            <p className="text-sm text-ink-subtle">Speculative notes are welcome and read by a human — {CONTACT}</p>
          </div>
        </Section>

        <Section title="How we work">
          <Card className="border border-line">
            <dl className="divide-y divide-line">
              {PRINCIPLES.map((p) => (
                <div key={p.title} className="grid gap-x-8 gap-y-1.5 p-5 sm:grid-cols-[180px_1fr] sm:p-6">
                  <dt className="text-base leading-[25px] text-ink">{p.title}</dt>
                  <dd className="text-sm leading-[25px] text-ink-muted">{p.body}</dd>
                </div>
              ))}
            </dl>
          </Card>
        </Section>
      </div>
    </Page>
  );
}
