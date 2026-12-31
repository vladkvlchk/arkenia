"use client";

import { createContext, forwardRef, useContext } from "react";
import * as TabsPrimitive from "@radix-ui/react-tabs";
import { cn } from "@/shared/lib/cn";

type TabsVariant = "underline" | "segmented";

const VariantContext = createContext<TabsVariant>("underline");

export const Tabs = TabsPrimitive.Root;

interface TabsListProps extends React.ComponentPropsWithoutRef<typeof TabsPrimitive.List> {
  /** "underline" for page-level sections, "segmented" for compact switches. */
  variant?: TabsVariant;
}

export const TabsList = forwardRef<React.ElementRef<typeof TabsPrimitive.List>, TabsListProps>(
  ({ className, variant = "underline", ...props }, ref) => (
    <VariantContext.Provider value={variant}>
      <TabsPrimitive.List
        ref={ref}
        className={cn(
          // The line is a shadow, so the mark of the open tab can lie on it. On a phone the row scrolls.
          variant === "underline" &&
            "flex gap-4 overflow-x-auto sm:gap-7 shadow-[inset_0_-1px_0_hsl(var(--line))] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          variant === "segmented" && "inline-flex h-[34px] items-stretch rounded-md bg-surface p-1",
          className
        )}
        {...props}
      />
    </VariantContext.Provider>
  )
);
TabsList.displayName = "TabsList";

export const TabsTrigger = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => {
  const variant = useContext(VariantContext);
  return (
    <TabsPrimitive.Trigger
      ref={ref}
      className={cn(
        "shrink-0 whitespace-nowrap text-ink-subtle transition-colors duration-150 hover:text-ink",
        "disabled:pointer-events-none disabled:text-ink-faint data-[state=active]:text-ink",
        variant === "underline" &&
          "border-b-2 border-transparent pb-3 text-[15px] leading-[22px] focus-visible:-outline-offset-2 data-[state=active]:border-accent sm:text-tab",
        variant === "segmented" &&
          "rounded-sm px-3 text-sm leading-none tracking-[-0.01em] data-[state=active]:bg-surface-2",
        className
      )}
      {...props}
    />
  );
});
TabsTrigger.displayName = "TabsTrigger";

export const TabsContent = forwardRef<
  React.ElementRef<typeof TabsPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Content>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Content
    ref={ref}
    className={cn("focus-visible:outline-none data-[state=active]:animate-fade-in", className)}
    {...props}
  />
));
TabsContent.displayName = "TabsContent";
