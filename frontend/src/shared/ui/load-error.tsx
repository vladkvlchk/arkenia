import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { Warning } from "./icons";

/** In place of what neither the server nor the network would give. */
export function LoadError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <EmptyState
      role="alert"
      icon={Warning}
      title="Couldn’t load this data"
      description="Your money is safe on-chain. We just can’t show the latest numbers right now."
      action={
        <Button variant="outline" onClick={onRetry}>
          Retry
        </Button>
      }
      className={className}
    />
  );
}
