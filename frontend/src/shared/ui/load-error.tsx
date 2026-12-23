import { cn } from "@/shared/lib/cn";
import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { Warning } from "./icons";
import { Skeleton } from "./skeleton";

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

interface NotLoadedProps {
  /** An answer is on its way. */
  isLoading: boolean;
  onRetry: () => void;
  /** For the placeholder: about the height of what will be here. */
  className?: string;
}

/** In place of what nobody has given yet. "There is none" would be a statement, and nobody has made it. */
export function NotLoaded({ isLoading, onRetry, className }: NotLoadedProps) {
  return isLoading ? <Skeleton className={cn("rounded-xl", className)} /> : <LoadError onRetry={onRetry} />;
}
