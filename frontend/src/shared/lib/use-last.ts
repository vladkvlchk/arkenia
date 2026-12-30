import { useRef } from "react";

/** What was last known about something, for as long as a newer answer to the same is on its way. */
export function useLast<T>(about: string, value: T | undefined): T | undefined {
  const last = useRef<{ about: string; value: T }>();
  if (value !== undefined) last.current = { about, value };
  return last.current?.about === about ? last.current.value : undefined;
}
