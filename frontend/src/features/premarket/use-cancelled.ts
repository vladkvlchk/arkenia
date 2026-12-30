"use client";

import { useEffect, useMemo, useState } from "react";
import type { ApiOrder } from "@/lib/api/client";

/**
 * Live orders without those that the viewer has just cancelled. A cancellation is on the chain at once, but reaches
 * the server up to 15 seconds later. Until then it is remembered here.
 */
export function useCancelled(orders?: ApiOrder[]) {
  const [cancelled, setCancelled] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (!orders) return;
    setCancelled((prev) => {
      const left = [...prev].filter((id) => orders.some((o) => o.id === id));
      return left.length < prev.size ? new Set(left) : prev;
    });
  }, [orders]);

  return {
    live: useMemo(() => orders?.filter((o) => !cancelled.has(o.id)), [orders, cancelled]),
    onCancelled: (id: string) => setCancelled((prev) => new Set(prev).add(id)),
  };
}
