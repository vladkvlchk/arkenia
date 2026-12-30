import { PERIODS, type Period } from "@/shared/lib/period";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./select";

interface PeriodSelectProps {
  value: Period;
  onValueChange: (period: Period) => void;
}

/** Stands beside the title of what it filters. */
export function PeriodSelect({ value, onValueChange }: PeriodSelectProps) {
  return (
    <Select value={value} onValueChange={(v) => onValueChange(v as Period)}>
      <SelectTrigger aria-label="Period">
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {PERIODS.map(({ value, label }) => (
          <SelectItem key={value} value={value}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
