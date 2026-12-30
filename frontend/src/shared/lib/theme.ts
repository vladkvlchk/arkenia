"use client";

import { useSyncExternalStore } from "react";

export type ThemeMode = "light" | "dark" | "system";

/** Also read by the script in app/layout.tsx, before the first paint. */
const KEY = "arkenia:theme";

/** For a browser that does not let us store anything: the choice holds until the page is closed. */
let unsaved: ThemeMode | undefined;
const listeners = new Set<() => void>();

function current(): ThemeMode {
  if (unsaved) return unsaved;
  try {
    const stored = localStorage.getItem(KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function isDark(): boolean {
  const mode = current();
  return mode === "dark" || (mode === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
}

function apply() {
  document.documentElement.classList.toggle("dark", isDark());
  listeners.forEach((listener) => listener());
}

function choose(mode: ThemeMode) {
  try {
    localStorage.setItem(KEY, mode);
    unsaved = undefined;
  } catch {
    unsaved = mode;
  }
  apply();
}

function subscribe(listener: () => void) {
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  listeners.add(listener);
  system.addEventListener("change", apply);
  window.addEventListener("storage", apply);
  return () => {
    listeners.delete(listener);
    system.removeEventListener("change", apply);
    window.removeEventListener("storage", apply);
  };
}

/** The colour theme. Whoever shows it and whoever changes it agree, in every tab. */
export function useTheme() {
  const mode = useSyncExternalStore(subscribe, current, () => "system" as const);
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  return { mode, dark, choose };
}
