"use client";

import Link from "next/link";
import { Button, Container } from "@/shared/ui";
import { Plus } from "@/shared/ui/icons";
import { useIsCreationPaused } from "@/lib/hooks/campaign";
import { HEADING } from "./heading";

export function StartCampaign() {
  const isPaused = useIsCreationPaused();

  return (
    <section>
      <Container className="flex flex-col items-center py-20 text-center lg:pb-28 lg:pt-32">
        <h2 className={HEADING}>Start a campaign</h2>
        <p className="mt-4 max-w-[500px] text-lg leading-6 text-ink-muted max-sm:text-balance">
          Open a pool for your deals. Send funds to work in rounds. Returns are split onchain.
        </p>
        {isPaused ? (
          <p className="mt-10 text-[15px] text-ink-subtle">New campaigns are paused right now.</p>
        ) : (
          <Button asChild className="mt-10 leading-5 tracking-normal max-sm:h-11 max-sm:px-5 sm:text-[13px]">
            <Link href="/create">
              <Plus />
              Create campaign
            </Link>
          </Button>
        )}
      </Container>
    </section>
  );
}
