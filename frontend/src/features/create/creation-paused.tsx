import Link from "next/link";
import { Button, EmptyState } from "@/shared/ui";
import { IS_TESTNET, TESTNET_URL } from "@/shared/config";

/** In place of the form while the factory takes no new campaigns. */
export function CreationPaused() {
  return (
    <EmptyState
      title="New campaigns are paused"
      description="Nobody can start a campaign right now. Those that are already here work as usual, and refunds and claims stay open."
      action={
        <div className="flex flex-wrap justify-center gap-3">
          <Button asChild>
            <Link href="/campaigns">See all campaigns</Link>
          </Button>
          {!IS_TESTNET && (
            <Button asChild variant="secondary">
              <a href={`${TESTNET_URL}/create`}>Try it on testnet</a>
            </Button>
          )}
        </div>
      }
    />
  );
}
