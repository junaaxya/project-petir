"use client";

import type { ActivationResult, ActivationSource } from "@/lib/warning/types";
import { IntegrationBadge, Panel, formatSec, formatWib } from "./ui";
import { useWarningStore } from "./WarningStore";

const SOURCE: Record<ActivationSource, string> = { manual: "Manual", automatic: "Otomatis", shadow: "Shadow" };
const RESULT: Record<ActivationResult, { label: string; cls: string }> = {
  queued: { label: "Antrean", cls: "bg-amber-400/15 text-amber-300" },
  acknowledged: { label: "Diterima", cls: "bg-sky-400/15 text-sky-300" },
  executing: { label: "Berjalan", cls: "bg-red-400/15 text-red-300" },
  success: { label: "Berhasil", cls: "bg-emerald-400/15 text-emerald-300" },
  failed: { label: "Gagal", cls: "bg-red-500/15 text-red-300" },
  stopped: { label: "Dihentikan", cls: "bg-amber-400/15 text-amber-300" },
  dry_run: { label: "Dry-run", cls: "bg-slate-400/15 text-slate-300" },
};
const MODE = { siren: "Sirine", speaker: "Speaker", both: "Sirine + speaker" } as const;

export function ActivationHistoryPanel() {
  const { history, isLoading, error, refresh } = useWarningStore();
  return (
    <Panel title="Riwayat aktivasi" description="Catatan persisten dari backend. Tidak ada record uji yang dibuat saat verifikasi rollout." badge={<IntegrationBadge kind="readonly" />}>
      {error ? <div className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Riwayat gagal dimuat. <button type="button" className="underline" onClick={() => void refresh()}>Coba lagi</button></div> : null}
      {isLoading ? <div className="h-24 animate-pulse rounded-xl bg-[var(--color-border)]" /> : history.length ? (
        <ul className="flex flex-col gap-2">
          {history.map((item) => (
            <li key={item.id} className="grid gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-4 md:grid-cols-[180px_minmax(0,1fr)_auto] md:items-center">
              <div>
                <p className="text-sm font-semibold text-[var(--color-text)]">{formatWib(item.requestedAt)}</p>
                <p className="text-xs text-[var(--color-text-muted)]">{SOURCE[item.source]} · {MODE[item.mode]}</p>
              </div>
              <div className="min-w-0">
                <p className="text-sm text-[var(--color-text)]"><span className="text-[var(--color-text-muted)]">Alasan:</span> {item.reason}</p>
                <p className="text-xs text-[var(--color-text-muted)]">{item.presetId ? `Preset ${item.presetId} · ` : ""}{item.sirenDurationSec ? formatSec(item.sirenDurationSec) : "Tanpa durasi sirine"} · volume {item.volume}%</p>
              </div>
              <span className={`justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold md:justify-self-end ${RESULT[item.result].cls}`}>{RESULT[item.result].label}</span>
            </li>
          ))}
        </ul>
      ) : <p className="rounded-xl border border-[var(--color-border)] p-4 text-sm text-[var(--color-text-muted)]">Belum ada aktivasi. Ini kondisi yang diharapkan sebelum izin uji fisik diberikan.</p>}
    </Panel>
  );
}
