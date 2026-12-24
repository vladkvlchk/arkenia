"use client";

import { useState } from "react";
import { cn } from "@/shared/lib/cn";
import { Button } from "./button";
import { EmptyState } from "./empty-state";
import { Spinner, Warning } from "./icons";
import { Skeleton } from "./skeleton";

/** Asks once more. Its promise ends when there is an answer, or when there is none again. */
type Retry = () => Promise<unknown>;

/** In place of what neither the server nor the network would give. */
export function LoadError({ onRetry, className }: { onRetry: Retry; className?: string }) {
  const [isAsking, setIsAsking] = useState(false);

  async function retry() {
    if (isAsking) return;
    setIsAsking(true);
    await onRetry();
    setIsAsking(false);
  }

  return (
    <EmptyState
      role="alert"
      icon={Warning}
      title="Couldn’t load this data"
      description="Your money is safe on-chain. We just can’t show the latest numbers right now."
      action={
        // Not `loading`: a disabled button loses the focus, and this one may be needed again.
        <Button variant="outline" onClick={retry} aria-busy={isAsking}>
          {isAsking && <Spinner />}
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
  onRetry: Retry;
  /** For the placeholder: about the height of what will be here. */
  className?: string;
}

/** In place of what nobody has given yet. "There is none" would be a statement, and nobody has made it. */
export function NotLoaded({ isLoading, onRetry, className }: NotLoadedProps) {
  return isLoading ? <Skeleton className={cn("rounded-xl", className)} /> : <LoadError onRetry={onRetry} />;
}
