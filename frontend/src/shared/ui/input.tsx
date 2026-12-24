import { forwardRef, useId } from "react";
import { cn } from "@/shared/lib/cn";

/** Every field of a form: a grey plate without an edge. The edge shows where the cursor is, or a mistake. */
export const inputClasses = cn(
  "w-full rounded-lg bg-surface-2 px-4 text-base text-ink placeholder:text-ink-faint",
  "ring-inset ring-ink transition-shadow duration-150 focus:outline-none focus:ring-[1.5px]",
  "disabled:cursor-not-allowed disabled:text-ink-faint",
  "aria-[invalid=true]:ring-[1.5px] aria-[invalid=true]:ring-danger"
);

export const Input = forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => <input ref={ref} className={cn(inputClasses, "h-12", className)} {...props} />
);
Input.displayName = "Input";

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => (
    <textarea ref={ref} className={cn(inputClasses, "block h-24 resize-none py-3 leading-[25px]", className)} {...props} />
  )
);
Textarea.displayName = "Textarea";

interface FieldProps {
  label: string;
  /** At the end of the row with the label: how much of the space is used. */
  labelEnd?: React.ReactNode;
  hint?: React.ReactNode;
  error?: string;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}

/** Label + control + hint/error. Errors replace hints — one message at a time. */
export function Field({ label, labelEnd, hint, error, htmlFor, className, children }: FieldProps) {
  const fallbackId = useId();
  const id = htmlFor ?? fallbackId;
  return (
    <div className={cn("min-w-0", className)}>
      <div className="mb-2.5 flex items-baseline justify-between gap-3 text-ink-subtle">
        <label htmlFor={htmlFor} className="text-sm">
          {label}
        </label>
        {labelEnd && <span className="text-xs">{labelEnd}</span>}
      </div>
      {children}
      <FieldNote id={`${id}-error`} error={error} hint={hint} />
    </div>
  );
}

/** What is wrong with a field, or else what may help to fill it. */
export function FieldNote({ id, error, hint }: { id: string; error?: string; hint?: React.ReactNode }) {
  if (error) {
    return (
      <p id={id} role="alert" className="mt-2 text-xs text-danger">
        {error}
      </p>
    );
  }
  return hint ? <p className="mt-2 text-xs text-ink-subtle">{hint}</p> : null;
}
