import { forwardRef } from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/shared/lib/cn";
import { Spinner } from "./icons";

const buttonVariants = cva(
  [
    "inline-flex shrink-0 select-none items-center justify-center gap-2 whitespace-nowrap rounded-md",
    "text-sm font-normal leading-none tracking-[-0.02em] transition-colors duration-150 ease-out",
    "disabled:pointer-events-none",
  ],
  {
    variants: {
      /**
       * Primary: the one thing to do here. It turns grey for as long as it cannot be done.
       * Secondary: solid grey, for what stands beside it and in the rows of a table.
       * Outline: white with an edge, on a card. Plain: white without one, on the page itself. Text: no surface.
       */
      variant: {
        primary: "bg-accent text-accent-on hover:bg-accent-hover disabled:bg-ink-subtle",
        secondary: "bg-ink-subtle text-accent-on hover:bg-ink-muted disabled:bg-ink-faint",
        outline: "border border-line-strong bg-surface text-ink hover:border-ink-faint disabled:text-ink-faint",
        plain: "bg-surface text-ink hover:text-ink-subtle disabled:text-ink-faint",
        text: "text-ink-subtle hover:text-ink disabled:text-ink-faint",
      },
      size: {
        xs: "h-[22px] rounded-sm px-2",
        sm: "h-[30px] px-[11px]",
        md: "h-[34px] px-3.5",
        lg: "h-10 px-3.5",
        xl: "h-11 px-5",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "md",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  /** Render as the child element (e.g. a next/link) while keeping button styles. */
  asChild?: boolean;
  /** Shows a spinner and disables the button. Keep the label visible — honest waiting. */
  loading?: boolean;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild, loading, disabled, children, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        ref={ref}
        // The browser's own default is "submit": in a form, "Cancel" would send it.
        type={asChild ? undefined : "button"}
        className={cn(buttonVariants({ variant, size }), className)}
        disabled={disabled || loading || undefined}
        {...props}
      >
        {asChild ? (
          children
        ) : (
          <>
            {loading && <Spinner />}
            {children}
          </>
        )}
      </Comp>
    );
  }
);
Button.displayName = "Button";
