"use client";

import type { LightningEvent, PaginationMeta } from "@/lib/api";
import { ApiRequestError } from "@/lib/api";
import type { LightningEventType } from "@contracts";
import { useState } from "react";
import { EmptyState } from "@/components/common/EmptyState";
import { Card } from "@/components/common/Card";
import { PaginationControls } from "@/components/common/PaginationControls";

function fmtTs(ts: string): string {
  return new Date(ts).toLocaleString("id-ID", {
    timeZone: "Asia/Jakarta",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

const EVENT_TYPE_LABELS: Record<LightningEventType, string> = {
  lightning: "Petir",
  disturber: "Gangguan",
  noise: "Derau",
};

const EVENT_TYPE_COLORS: Record<LightningEventType, string> = {
  lightning: "text-amber-400",
  disturber: "text-indigo-400",
  noise: "text-slate-400",
};

const CSV_COLUMNS: { key: keyof LightningEvent; label: string }[] = [
  { key: "ts_pi_utc", label: "Waktu" },
  { key: "event_type", label: "Tipe" },
  { key: "distance_km", label: "Jarak (km)" },
  { key: "energy_raw", label: "Energi" },
  { key: "noise_level", label: "Tingkat Derau" },
];

function formatWib(ts: string): string {
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).format(new Date(ts));
}

function csvValue(value: unknown): string {
  const text = String(value ?? "");
  return /[",\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function exportCsv(events: LightningEvent[]) {
  const disclosedColumns = CSV_COLUMNS.filter((column) =>
    events.some((event) => Object.prototype.hasOwnProperty.call(event, column.key)),
  );
  const valueColumns = disclosedColumns.filter((column) => column.key !== "ts_pi_utc");
  const header = ["Waktu WIB", "Waktu UTC", ...valueColumns.map((c) => c.label)].join(",");
  const rows = events.map((event) => [
    formatWib(event.ts_pi_utc),
    event.ts_pi_utc,
    ...valueColumns.map((column) => event[column.key]),
  ].map(csvValue).join(","));
  const csv = [header, ...rows].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `lightning-events-${new Date().toISOString().slice(0, 19).replace(/:/g, "-")}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

interface LightningEventsTableProps {
  items: LightningEvent[];
  loading: boolean;
  pagination?: PaginationMeta | null;
  onPageChange?: (page: number) => void;
  onExport?: () => Promise<LightningEvent[]>;
  title?: string;
  detail?: string;
}

export function LightningEventsTable({ items, loading, pagination = null, onPageChange, onExport, title = "Daftar Kejadian Individual", detail = "Hanya sambaran petir yang tercatat sebagai kejadian individual" }: LightningEventsTableProps) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);

  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      exportCsv(onExport ? await onExport() : items);
    } catch (error) {
      if (error instanceof ApiRequestError && error.code === "EXPORT_TOO_LARGE") {
        setExportError("Hasil melebihi batas ekspor 10.000 kejadian. Persempit rentang tanggal atau filter, lalu coba lagi.");
      } else {
        setExportError("Ekspor gagal disiapkan. Coba lagi atau persempit rentang tanggal.");
      }
    } finally {
      setExporting(false);
    }
  };

  if (loading) {
    return (
      <Card>
        <div className="h-48 animate-pulse rounded bg-[var(--color-border)]" />
      </Card>
    );
  }

  return (
    <Card>
      <div className="mb-3 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-medium uppercase tracking-wider text-[var(--color-text-muted)]">
            {title}
            <span className="ml-2 font-normal normal-case">({items.length} kejadian)</span>
          </p>
          <p className="mt-0.5 text-xs text-[var(--color-text-muted)]">
            {detail}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void handleExport()}
          disabled={items.length === 0 || exporting}
          className="shrink-0 self-start rounded-md border border-[var(--color-border)] bg-[var(--color-surface)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)] transition-colors hover:border-sea hover:text-sea disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:border-[var(--color-border)] disabled:hover:text-[var(--color-text)] sm:self-auto sm:py-1"
        >
          {exporting ? "Menyiapkan CSV..." : onExport ? "Ekspor semua (maks. 10.000)" : "Ekspor halaman ini"}
        </button>
      </div>

      {exportError && (
        <p role="alert" className="mb-3 rounded-md border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {exportError}
        </p>
      )}

      {items.length === 0 ? (
        <EmptyState message="Belum ada sambaran" detail="Sensor belum mendeteksi sambaran petir. Info gangguan dan derau tersedia di tabel ringkasan di atas." />
      ) : (
        <>
          <ul className="flex flex-col gap-2 sm:hidden">
            {items.map((event) => {
              const typeColor = event.event_type ? EVENT_TYPE_COLORS[event.event_type] : "text-[var(--color-text-muted)]";
              const typeLabel = event.event_type ? EVENT_TYPE_LABELS[event.event_type] : "—";
              return (
                <li key={event.event_id ?? event.edge_id ?? event.ts_pi_utc} className="rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 px-3 py-2.5">
                  <div className="flex items-center justify-between gap-3">
                    <span className={`text-sm font-semibold ${typeColor}`}>{typeLabel}</span>
                    <span className="font-mono text-xs tabular-nums text-[var(--color-text-muted)]">{fmtTs(event.ts_pi_utc)}</span>
                  </div>
                  <dl className="mt-1.5 grid grid-cols-3 gap-2 text-xs">
                    <div><dt className="text-[var(--color-text-muted)]">Jarak</dt><dd className="text-[var(--color-text)]">{event.distance_km != null ? `${event.distance_km} km` : "—"}</dd></div>
                    <div><dt className="text-[var(--color-text-muted)]">Energi</dt><dd className="text-[var(--color-text)]">{event.energy_raw ?? "—"}</dd></div>
                    <div><dt className="text-[var(--color-text-muted)]">Derau</dt><dd className="text-[var(--color-text)]">{event.noise_level ?? "—"}</dd></div>
                  </dl>
                </li>
              );
            })}
          </ul>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[var(--color-border)]">
                  <th className="pb-2 text-left text-xs font-medium text-[var(--color-text-muted)]">
                    Waktu
                  </th>
                  <th className="pb-2 text-left text-xs font-medium text-[var(--color-text-muted)]">
                    Tipe
                  </th>
                  <th className="pb-2 text-right text-xs font-medium text-[var(--color-text-muted)]">
                    Jarak (km)
                  </th>
                  <th className="pb-2 text-right text-xs font-medium text-[var(--color-text-muted)]">
                    Energi
                  </th>
                  <th className="pb-2 text-right text-xs font-medium text-[var(--color-text-muted)]">
                    Tingkat Derau
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((event) => {
                  const typeColor =
                    event.event_type ? EVENT_TYPE_COLORS[event.event_type] : "text-[var(--color-text-muted)]";
                  const typeLabel =
                    event.event_type ? EVENT_TYPE_LABELS[event.event_type] : "—";
                  return (
                    <tr
                      key={event.event_id ?? event.edge_id ?? event.ts_pi_utc}
                      className="border-b border-[var(--color-border)] last:border-0"
                    >
                      <td className="py-2 text-[var(--color-text)]">{fmtTs(event.ts_pi_utc)}</td>
                      <td className={`py-2 font-medium ${typeColor}`}>{typeLabel}</td>
                      <td className="py-2 text-right text-[var(--color-text)]">
                        {event.distance_km != null ? event.distance_km : "—"}
                      </td>
                      <td className="py-2 text-right text-[var(--color-text)]">
                        {event.energy_raw != null ? event.energy_raw : "—"}
                      </td>
                      <td className="py-2 text-right text-[var(--color-text)]">
                        {event.noise_level != null ? event.noise_level : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {pagination && onPageChange && (
            <PaginationControls
              page={pagination.page}
              totalPages={pagination.total_pages}
              totalItems={pagination.total_items}
              pageSize={pagination.page_size}
              onPageChange={onPageChange}
            />
          )}
        </>
      )}
    </Card>
  );
}
