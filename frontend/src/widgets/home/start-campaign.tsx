import Link from "next/link";
import { Plus } from "lucide-react";
import { Button } from "@/shared/ui";
import { HEADING, HomeContainer } from "./home-container";

export function StartCampaign() {
  return (
    <section>
      <HomeContainer className="flex flex-col items-center py-20 text-center lg:pb-28 lg:pt-32">
        <h2 className={HEADING}>Start a campaign</h2>
        <p className="mt-4 max-w-[500px] text-lg leading-6 text-ink-muted max-sm:text-balance">
          Open a pool for your deals. Send funds to work in rounds. Returns are split onchain.
        </p>
        <Button asChild className="mt-10 h-11 px-5 font-normal sm:h-[34px] sm:px-3.5 sm:text-[13px]">
          <Link href="/create">
            <Plus className="h-4 w-4" strokeWidth={1.5} aria-hidden />
            Create campaign
          </Link>
        </Button>
      </HomeContainer>
    </section>
  );
}
