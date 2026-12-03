"use client";

import type { HistoryRangePreset } from "@/lib/historyFilters";
import { formatDateRangeSummary, HISTORY_RANGE_OPTIONS } from "@/lib/historyFilters";

interface HistoryFilterBarProps {
  preset: HistoryRangePreset;
  fromDate: string;
  toDate: string;
  onPresetChange: (preset: HistoryRangePreset) => void;
  onFromDateChange: (value: string) => void;
  onToDateChange: (value: string) => void;
}

export function HistoryFilterBar({
  preset,
  fromDate,
  toDate,
  onPresetChange,
  onFromDateChange,
  onToDateChange,
}: HistoryFilterBarProps) {
  const summary = formatDateRangeSummary(fromDate, toDate);
  const inputCls =
    "min-h-11 w-full min-w-0 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-3 text-sm text-[var(--color-text)] outline-none transition-colors focus:border-sea";
  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)]/80 p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-muted)]">Rentang waktu</p>
          <p className="mt-0.5 text-sm font-semibold text-[var(--color-text)]">{summary}</p>
        </div>
        <span className="rounded-full border border-[var(--color-border)] px-2.5 py-1 text-[11px] text-[var(--color-text-muted)]">Waktu WIB</span>
      </div>
      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)] lg:items-end">
        <div className="grid grid-cols-5 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-1" role="group" aria-label="Pilihan rentang cepat">
          {HISTORY_RANGE_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              aria-pressed={preset === opt.value}
              onClick={() => onPresetChange(opt.value)}
              className={`min-h-9 whitespace-nowrap rounded-lg px-1 text-xs font-medium transition-colors sm:text-sm ${
                preset === opt.value
                  ? "bg-accent font-semibold text-slate-950"
                  : "text-[var(--color-text-muted)] hover:bg-white/5 hover:text-[var(--color-text)]"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-[var(--color-text-muted)]">Mulai</span>
            <input type="date" value={fromDate} onChange={(event) => onFromDateChange(event.target.value)} className={inputCls} />
          </label>
          <label className="flex min-w-0 flex-col gap-1.5">
            <span className="text-xs font-medium text-[var(--color-text-muted)]">Sampai</span>
            <input type="date" value={toDate} onChange={(event) => onToDateChange(event.target.value)} className={inputCls} />
          </label>
        </div>
      </div>
      <p className="text-xs text-[var(--color-text-muted)]">Untuk melihat satu hari, isi tanggal mulai dan sampai dengan tanggal yang sama.</p>
    </div>
  );
}
