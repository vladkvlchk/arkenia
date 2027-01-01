"use client";

import { useState } from "react";
import { Container } from "@/shared/ui";
import { cn } from "@/shared/lib/cn";
import { TOKEN_SYMBOL } from "@/shared/config";
import { HEADING } from "./heading";
import { StepPicture } from "./step-picture";

const STEPS = [
  {
    title: "Deposit",
    body: `Add ${TOKEN_SYMBOL} to the campaign pool. Until it's sent to work, refund 1:1 anytime. You do not have to ask the creator.`,
  },
  {
    title: "Sent to work",
    body: "The creator takes the same part of every deposit, and you get shares of that round. This money is at risk. The rest stays refundable.",
  },
  {
    title: "Profit returned",
    body: "The creator pays returns to the round. The contract splits them by shares, down to the last unit.",
  },
  {
    title: "Claim or sell",
    body: "Claim your part whenever you like. If you would rather not wait, sell your shares on the premarket.",
  },
];

/** One step is always open: the picture beside the list shows it. */
export function HowItWorks() {
  const [open, setOpen] = useState(0);

  return (
    <section id="how-it-works" className="max-lg:scroll-mt-8">
      <Container className="py-16 lg:py-32">
        <h2 className={HEADING}>How it works</h2>
        <p className="mt-[15px] max-w-[300px] text-lg leading-6 text-ink-muted">
          Refund 1:1 until your money is sent to work.
        </p>

        <div className="mt-12 grid gap-x-[122px] lg:mt-14 lg:grid-cols-[488fr_590fr]">
          <div>
            {STEPS.map(({ title, body }, i) => (
              <div key={title} className="border-t border-line pb-1">
                <h3 className="font-serif">
                  <button
                    type="button"
                    id={`step-${i}`}
                    aria-expanded={i === open}
                    aria-controls={`step-${i}-text`}
                    onClick={() => setOpen(i)}
                    className={cn(
                      "block w-full pb-[18px] pt-[22px] text-left text-[28px] leading-10 tracking-[-0.01em] transition-colors duration-200 sm:text-[32px]",
                      i === open ? "text-ink" : "text-ink-subtle hover:text-ink"
                    )}
                  >
                    {title}
                  </button>
                </h3>
                <div
                  id={`step-${i}-text`}
                  role="region"
                  aria-labelledby={`step-${i}`}
                  className={cn(
                    "grid transition-[grid-template-rows,visibility] duration-300 ease-out",
                    i === open ? "visible grid-rows-[1fr]" : "invisible grid-rows-[0fr]"
                  )}
                >
                  <div className="overflow-hidden">
                    <p className="max-w-[340px] pb-5 text-lg leading-6 text-ink-muted max-lg:max-w-[520px]">{body}</p>
                    <StepPicture step={i} className="mb-10 ml-px mt-2 lg:hidden" />
                  </div>
                </div>
              </div>
            ))}
          </div>

          <div className="grain relative isolate grid h-[434px] place-items-center rounded-[18px] border border-line-strong bg-field [--grain-share:.6] max-lg:hidden">
            <StepPicture step={open} className="z-10" />
          </div>
        </div>
      </Container>
    </section>
  );
}
