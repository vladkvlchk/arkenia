"use client";

import { forwardRef } from "react";
import * as SelectPrimitive from "@radix-ui/react-select";
import { cn } from "@/shared/lib/cn";
import { Check, ChevronDown } from "./icons";

/**
 * Select — a listbox the design system can actually style.
 *
 * A native `<select>` renders its options with the operating system, so the menu ignores every
 * token in here: it arrives in the OS font at the OS size with the OS highlight colour, and looks
 * like a different product on every machine. Radix keeps the roles, keyboard behaviour and
 * typeahead a native select gives for free while letting the popup be ours.
 */
export const Select = SelectPrimitive.Root;
export const SelectValue = SelectPrimitive.Value;

// Once a menu closes, the browser draws the focus ring around its trigger, even for somebody who has only used
// a mouse or a finger. The ring is for the keyboard, so it has to be known what was used last.
let byPointer = false;
if (typeof window !== "undefined") {
  window.addEventListener("pointerdown", () => (byPointer = true), true);
  window.addEventListener("keydown", () => (byPointer = false), true);
}

export const SelectTrigger = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Trigger
    ref={ref}
    onFocus={(e) => e.currentTarget.toggleAttribute("data-quiet", byPointer)}
    className={cn(
      "inline-flex h-[34px] shrink-0 cursor-pointer items-center gap-3 rounded-md bg-surface px-3",
      "whitespace-nowrap text-sm leading-none tracking-[-0.01em] text-ink data-[quiet]:outline-none",
      className
    )}
    {...props}
  >
    {children}
    <SelectPrimitive.Icon asChild>
      <ChevronDown className="text-ink-subtle" />
    </SelectPrimitive.Icon>
  </SelectPrimitive.Trigger>
));
SelectTrigger.displayName = "SelectTrigger";

export const SelectContent = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Content>
>(({ className, children, position = "popper", ...props }, ref) => (
  <SelectPrimitive.Portal>
    <SelectPrimitive.Content
      ref={ref}
      position={position}
      sideOffset={6}
      className={cn(
        "z-50 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)]",
        "overflow-hidden rounded-lg border border-line bg-surface p-1 shadow-card animate-fade-in",
        className
      )}
      {...props}
    >
      <SelectPrimitive.Viewport>{children}</SelectPrimitive.Viewport>
    </SelectPrimitive.Content>
  </SelectPrimitive.Portal>
));
SelectContent.displayName = "SelectContent";

export const SelectItem = forwardRef<
  React.ElementRef<typeof SelectPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof SelectPrimitive.Item>
>(({ className, children, ...props }, ref) => (
  <SelectPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex h-8 cursor-pointer select-none items-center rounded-md pl-2.5 pr-9",
      "text-sm text-ink-subtle outline-none",
      "data-[highlighted]:bg-surface-2 data-[highlighted]:text-ink data-[state=checked]:text-ink",
      className
    )}
    {...props}
  >
    <SelectPrimitive.ItemText>{children}</SelectPrimitive.ItemText>
    <SelectPrimitive.ItemIndicator className="absolute right-2.5">
      <Check className="h-3 w-3" />
    </SelectPrimitive.ItemIndicator>
  </SelectPrimitive.Item>
));
SelectItem.displayName = "SelectItem";
