import { cn } from "@/shared/lib/cn";
import { Check } from "./icons";

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  children: React.ReactNode;
}

export function Checkbox({ className, children, ...props }: CheckboxProps) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2.5 text-sm text-ink", className)}>
      <span className="relative mt-0.5 h-4 w-4 shrink-0">
        <input
          type="checkbox"
          className="peer absolute inset-0 cursor-pointer appearance-none rounded-[2px] border border-ink-faint bg-surface transition-colors duration-150 checked:border-accent checked:bg-accent"
          {...props}
        />
        <Check
          strokeWidth={2.25}
          className="pointer-events-none absolute left-[3px] top-[3px] hidden h-2.5 w-2.5 text-accent-on peer-checked:block"
        />
      </span>
      {children}
    </label>
  );
}
