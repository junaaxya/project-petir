"use client";

import { QueryErrorState } from "@/components/common/QueryState";
import { useSirenAuditLatest } from "@/hooks/useSirenAudit";
import { SEED_DEVICES } from "@/lib/warning/mockData";
import type { DeviceHealth } from "@/lib/warning/types";
import { DEFAULT_NODE_ID } from "@/lib/station";
import { IntegrationBadge, Panel, formatWib } from "./ui";
import { currentPhase, useWarningStore } from "./WarningStore";

const HEALTH: Record<DeviceHealth, { label: string; dot: string; text: string }> = {
  ready: { label: "Siap", dot: "bg-emerald-400", text: "text-emerald-300" },
  active: { label: "Aktif", dot: "bg-red-400 animate-pulse", text: "text-red-300" },
  fault: { label: "Gangguan", dot: "bg-red-500", text: "text-red-300" },
  unknown: { label: "Validasi", dot: "bg-slate-400", text: "text-slate-300" },
};

const AUDIT_STATUS: Record<string, string> = {
  queued: "Menunggu antrean",
  dispatched: "Dikirim ke node",
  acknowledged: "Diterima node",
  executing: "Sedang dijalankan",
  success: "Berhasil",
  failed: "Gagal",
  rejected: "Ditolak",
};

export function DeviceStatusPanel() {
  const { run } = useWarningStore();
  const phase = run ? currentPhase(run) : null;
  const latest = useSirenAuditLatest(DEFAULT_NODE_ID);

  const devices = SEED_DEVICES.map((d) => {
    if (d.id === "relay" || d.id === "fort") return { ...d, health: phase?.fort ? ("active" as const) : d.health };
    if (d.id === "speaker" || d.id === "soundcard") return { ...d, health: phase?.speaker ? ("active" as const) : d.health };
    return d;
  });

  return (
    <div className="grid gap-4 xl:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      <Panel title="Status perangkat" description="Diperbarui langsung saat simulasi berjalan." badge={<IntegrationBadge kind="simulated" />}>
        <ul className="grid gap-2 sm:grid-cols-2">
          {devices.map((d) => {
            const h = HEALTH[d.health];
            return (
              <li key={d.id} className={`flex items-start gap-3 rounded-xl border p-3 ${d.health === "active" ? "border-red-500/40 bg-red-500/10" : "border-[var(--color-border)] bg-[var(--color-bg)]/50"}`}>
                <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${h.dot}`} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="flex items-center justify-between gap-2">
                    <span className="truncate text-sm font-semibold text-[var(--color-text)]">{d.name}</span>
                    <span className={`text-xs font-semibold ${h.text}`}>{h.label}</span>
                  </span>
                  <span className="block text-xs text-[var(--color-text-muted)]">{d.detail}</span>
                </span>
              </li>
            );
          })}
        </ul>
      </Panel>

      <Panel title="Status audit backend" description="Perintah uji terakhir yang tercatat di server." badge={<IntegrationBadge kind="readonly" />}>
        {latest.isError ? (
          <QueryErrorState error={latest.error} onRetry={() => latest.refetch()} label="Audit sirine" />
        ) : latest.isLoading ? (
          <div className="h-24 animate-pulse rounded-xl bg-[var(--color-border)]" />
        ) : latest.data?.latest ? (
          <dl className="grid grid-cols-2 gap-3 text-sm">
            <div><dt className="text-xs text-[var(--color-text-muted)]">Status</dt><dd className="font-semibold text-[var(--color-text)]">{AUDIT_STATUS[latest.data.latest.status] ?? latest.data.latest.status}</dd></div>
            <div><dt className="text-xs text-[var(--color-text-muted)]">Waktu</dt><dd className="text-[var(--color-text)]">{formatWib(latest.data.latest.requestedAt)}</dd></div>
            <div className="col-span-2"><dt className="text-xs text-[var(--color-text-muted)]">Hasil</dt><dd className="text-[var(--color-text)]">{latest.data.latest.resultMessage ?? "—"}</dd></div>
          </dl>
        ) : (
          <p className="text-sm text-[var(--color-text-muted)]">Belum ada perintah uji yang tercatat.</p>
        )}
      </Panel>
    </div>
  );
}
