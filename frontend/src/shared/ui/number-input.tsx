"use client";

import { useId } from "react";
import { cn } from "@/shared/lib/cn";
import { normalizeAmountInput, toAmountString, TOKEN_DECIMALS } from "@/shared/lib/amount";
import { fmtAmount, fmtNum } from "@/shared/lib/format";
import { Field, inputClasses } from "./input";

interface NumberInputProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Token suffix inside the control, e.g. "tUSDC". */
  suffix?: string;
  /** When set, shows "Balance …" in the label row and enables the Max action. */
  balance?: number;
  balanceLabel?: string;
  /**
   * How the balance reads: money style (two decimals) by default, "auto" for every digit it has.
   * Shares need "auto": rounded to two decimals, 9.999999 reads as 10.00 and 0.000001 as 0.00.
   */
  balancePrecision?: "auto";
  /** Token precision. Extra digits are truncated, never rounded — see toAmountString. */
  maxDecimals?: number;
  placeholder?: string;
  error?: string;
  hint?: React.ReactNode;
  disabled?: boolean;
  id?: string;
  /** For a parent that moves focus here, e.g. after choosing the value of another field. */
  inputRef?: React.Ref<HTMLInputElement>;
  className?: string;
}

/** Decimal amount input: token unit inside the field, honest Max. */
export function NumberInput({
  label,
  value,
  onChange,
  suffix,
  balance,
  balanceLabel = "Balance",
  balancePrecision,
  maxDecimals = TOKEN_DECIMALS,
  placeholder = "0.00",
  error,
  hint,
  disabled,
  id,
  inputRef,
  className,
}: NumberInputProps) {
  const autoId = useId();
  const inputId = id ?? autoId;

  function handleChange(raw: string) {
    onChange(normalizeAmountInput(raw, maxDecimals));
  }

  return (
    <Field
      label={label}
      htmlFor={inputId}
      error={error}
      hint={hint}
      className={className}
      labelEnd={
        balance !== undefined && (
          <span>
            {balanceLabel} {balancePrecision === "auto" ? fmtNum(balance) : fmtAmount(balance)}
          </span>
        )
      }
    >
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
          onChange={(e) => handleChange(e.target.value)}
          className={cn(inputClasses, "h-11 pr-24 text-[15px]")}
        />
        <div className="absolute inset-y-0 right-3 flex items-center gap-2">
          {balance !== undefined && (
            <button
              type="button"
              disabled={disabled}
              onClick={() => onChange(toAmountString(balance, maxDecimals))}
              className="rounded-sm text-[13px] font-medium text-accent transition-colors duration-150 hover:text-accent-hover disabled:opacity-45"
            >
              Max
            </button>
          )}
          {suffix && <span className="text-[13px] text-ink-subtle">{suffix}</span>}
        </div>
      </div>
    </Field>
  );
}
