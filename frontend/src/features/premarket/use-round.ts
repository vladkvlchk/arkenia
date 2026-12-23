import { useState } from "react";

/**
 * The round that a form is for: the newest one to begin with, and after that only what the person chooses. A newer one
 * may arrive at any moment, and it must not get an order that was written for this one.
 */
export function useRound(newest: number | undefined) {
  const [round, choose] = useState(newest);
  // While rendering, and not in an effect: there is no moment in which another one could take its place.
  if (round === undefined && newest !== undefined) choose(newest);
  return [round ?? newest, choose] as const;
}
