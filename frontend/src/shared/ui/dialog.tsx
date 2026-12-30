"use client";

import { forwardRef } from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { cn } from "@/shared/lib/cn";
import { Cross } from "./icons";

export const Dialog = DialogPrimitive.Root;
export const DialogTrigger = DialogPrimitive.Trigger;
export const DialogClose = DialogPrimitive.Close;

interface DialogContentProps extends Omit<React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content>, "title"> {
  /** Left out by a window that puts its own `DialogTitle` further down. */
  title?: React.ReactNode;
  /** One quiet line under the title. */
  description?: React.ReactNode;
  /** Buttons under a line of their own, for a form. */
  footer?: React.ReactNode;
}

export const DialogContent = forwardRef<React.ElementRef<typeof DialogPrimitive.Content>, DialogContentProps>(
  ({ className, title, description, footer, children, ...props }, ref) => (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay className="fixed inset-0 z-50 animate-fade-in bg-black/45 dark:bg-black/60" />
      <DialogPrimitive.Content
        ref={ref}
        {...(!description && { "aria-describedby": undefined })}
        className={cn(
          "fixed left-1/2 top-1/2 z-50 max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-[480px] -translate-x-1/2 -translate-y-1/2",
          "overflow-y-auto rounded-xl bg-surface shadow-card animate-zoom-in focus:outline-none",
          className
        )}
        {...props}
      >
        <div className="p-5 sm:p-6">
          {title && <DialogTitle className="pr-10">{title}</DialogTitle>}
          {description && (
            <DialogPrimitive.Description className="mt-1 text-xs leading-[15.6px] text-ink-subtle">
              {description}
            </DialogPrimitive.Description>
          )}
          <div className={cn("flex flex-col gap-5", title && "mt-5")}>{children}</div>
        </div>
        {footer && <div className="flex justify-end gap-2 border-t border-line px-5 py-4 sm:px-6">{footer}</div>}
        <DialogPrimitive.Close
          aria-label="Close"
          className="absolute right-3 top-[17px] grid h-10 w-10 place-items-center rounded-md text-ink-subtle transition-colors duration-150 hover:text-ink sm:right-4"
        >
          <Cross className="h-[15px] w-[15px]" />
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  )
);
DialogContent.displayName = "DialogContent";

export const DialogTitle = forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title ref={ref} className={cn("text-heading text-ink", className)} {...props} />
));
DialogTitle.displayName = "DialogTitle";
