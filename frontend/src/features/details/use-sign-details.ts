"use client";

import { useCallback } from "react";
import { useToast } from "@/shared/ui";
import { requestSignature } from "@/lib/details";

/** Opens the wallet to sign pending details, and says so when there is nothing left to sign. */
export function useSignDetails() {
  const { toast } = useToast();
  return useCallback(
    async (id: string) => {
      if ((await requestSignature(id)) !== "superseded") return;
      toast({
        title: "Newer details are already published",
        description: "They were changed on another device after you typed these, so these were not published.",
        intent: "info",
      });
    },
    [toast]
  );
}
