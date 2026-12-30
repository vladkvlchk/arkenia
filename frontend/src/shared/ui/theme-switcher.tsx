"use client";

import { cn } from "@/shared/lib/cn";
import { useTheme, type ThemeMode } from "@/shared/lib/theme";
import { Display, Moon, Sun, type Icon } from "./icons";

const OPTIONS: { mode: ThemeMode; label: string; Icon: Icon }[] = [
  { mode: "light", label: "Light", Icon: Sun },
  { mode: "dark", label: "Dark", Icon: Moon },
  { mode: "system", label: "System", Icon: Display },
];

/** Light, dark, or whatever the device is set to. `compact` leaves only the icons. */
export function ThemeSwitcher({ compact }: { compact?: boolean }) {
  const { mode: chosen, choose } = useTheme();

  return (
    <div
      role="group"
      aria-label="Color theme"
      className={cn(
        "inline-flex items-center gap-0.5 rounded-md p-0.5",
        compact ? "flex-row-reverse rounded-lg bg-surface p-[3px] shadow-soft dark:bg-surface-2" : "border border-line"
      )}
    >
      {OPTIONS.map(({ mode, label, Icon }) => (
        <button
          key={mode}
          type="button"
          onClick={() => choose(mode)}
          aria-pressed={mode === chosen}
          aria-label={label}
          title={label}
          className={cn(
            "inline-flex h-7 items-center gap-1.5 text-xs transition-colors duration-150",
            compact ? "w-7 justify-center rounded-md" : "rounded px-2",
            mode !== chosen && "text-ink-muted hover:text-ink",
            mode === chosen && (compact ? "bg-surface-2 text-ink dark:bg-surface" : "bg-accent text-accent-on")
          )}
        >
          <Icon className={cn(!compact && "h-3.5 w-3.5")} />
          {!compact && <span className="hidden sm:inline">{label}</span>}
        </button>
      ))}
    </div>
  );
}
