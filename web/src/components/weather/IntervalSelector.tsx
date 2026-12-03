"use client";

import type { WeatherHistoryParams } from "@/lib/api";

type Interval = WeatherHistoryParams["interval"];

const OPTIONS: { label: string; value: Interval }[] = [
  { label: "Data asli", value: "raw" },
  { label: "1 menit", value: "1m" },
  { label: "5 menit", value: "5m" },
  { label: "15 menit", value: "15m" },
  { label: "1 jam", value: "1h" },
];

interface IntervalSelectorProps {
  value: Interval;
  onChange: (interval: Interval) => void;
  disableRaw?: boolean;
}

export function IntervalSelector({ value, onChange, disableRaw = false }: IntervalSelectorProps) {
  return (
    <div className="grid w-full grid-cols-5 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-surface)] p-1 sm:w-auto" role="group" aria-label="Interval data">
      {OPTIONS.map((opt) => {
        const disabled = disableRaw && opt.value === "raw";
        return (
          <button
            key={opt.value}
            type="button"
            disabled={disabled}
            onClick={() => onChange(opt.value)}
            aria-pressed={value === opt.value}
            className={`min-h-9 whitespace-nowrap rounded-lg px-2 text-xs font-medium transition-colors sm:px-3 sm:text-sm ${
              value === opt.value
                ? "bg-accent font-semibold text-slate-950"
                : disabled
                  ? "cursor-not-allowed text-[var(--color-text-muted)] opacity-40"
                  : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"
            }`}
            title={disabled ? "Data asli hanya tersedia sampai 7 hari" : undefined}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
}
