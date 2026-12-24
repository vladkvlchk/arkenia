"use client";

import { TabsList, TabsTrigger } from "@/shared/ui";
import { ApiError } from "@/lib/api/client";
import type { useUpdates } from "@/lib/hooks/updates";

interface UpdatesTabProps {
  updates: ReturnType<typeof useUpdates>;
  isCreator: boolean;
}

/**
 * The name of the tab. It is grey for as long as there is nothing to read behind it, but the creator can always open
 * it: the first update has to be written somewhere. A list of its own, because a link stands between it and the others.
 */
export function UpdatesTab({ updates: { list, error, isLoading }, isCreator }: UpdatesTabProps) {
  const refusal = !list && error instanceof ApiError ? error.code : undefined;
  if (refusal === "http_404") return null; // the server is older than this page
  const isEmpty = list ? list.length === 0 && !isCreator : isLoading || refusal === "unknown_campaign";
  return (
    <TabsList className="overflow-visible shadow-none">
      <TabsTrigger value="updates" disabled={isEmpty}>
        Updates
      </TabsTrigger>
    </TabsList>
  );
}
