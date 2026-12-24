"use client";

import { useId } from "react";
import { cn } from "@/shared/lib/cn";
import { normalizeAmountInput, toAmountString, TOKEN_DECIMALS } from "@/shared/lib/amount";
import { FieldNote, inputClasses } from "./input";

interface NumberInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Unit inside the control, e.g. "tUSDC". */
  suffix?: string;
  /** The most that makes sense here. Adds the button that fills it in. */
  max?: number;
  /** Under the field, beside Max: what that most is made of. */
  note?: React.ReactNode;
  /** Token precision. Extra digits are truncated, never rounded — see toAmountString. */
  maxDecimals?: number;
  placeholder?: string;
  error?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  /** For a parent that moves focus here, e.g. after choosing the value of another field. */
  inputRef?: React.Ref<HTMLInputElement>;
  /** Quieter label, for a window whose other lines are of that size. */
  size?: "md" | "lg";
  className?: string;
}

/** An amount of money or shares, in large figures. */
export function NumberInput({
  label,
  value,
  onChange,
  suffix,
  max,
  note,
  maxDecimals = TOKEN_DECIMALS,
  placeholder = "0.00",
  error,
  hint,
  disabled,
  id,
  inputRef,
  size = "lg",
  className,
}: NumberInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;

  const fillMax = max !== undefined && (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(toAmountString(max, maxDecimals))}
      className="shrink-0 text-sm text-ink transition-colors duration-150 hover:text-ink-subtle disabled:text-ink-faint"
    >
      Max
    </button>
  );

  return (
    <div className={cn("min-w-0", className)}>
      <label
        htmlFor={inputId}
        className={cn("mb-2 block text-ink-subtle", size === "lg" ? "text-base leading-[25px]" : "text-sm")}
      >
        {label}
      </label>
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          inputMode="decimal"
          autoComplete="off"
          spellCheck={false}
          placeholder={placeholder}
          value={value}
          disabled={disabled}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${inputId}-error` : undefined}
          onChange={(e) => onChange(normalizeAmountInput(e.target.value, maxDecimals))}
          className={cn(inputClasses, "text-lead", size === "lg" ? "h-16" : "h-[60px]", (suffix || fillMax) && "pr-20")}
        />
        {(suffix || (fillMax && !note)) && (
          <span className="absolute inset-y-0 right-4 flex items-center gap-2 text-sm text-ink-subtle">
            {suffix}
            {!note && fillMax}
          </span>
        )}
      </div>
      {note && (
        <div className="mt-2 flex items-baseline justify-between gap-3">
          <span className="min-w-0 text-xs text-ink-subtle">{note}</span>
          {fillMax}
        </div>
      )}
      <FieldNote id={`${inputId}-error`} error={error} hint={hint} />
    </div>
  );
}
