"use client";

import type { ActivationResult, ActivationSource } from "@/lib/warning/types";
import { IntegrationBadge, Panel, formatSec, formatWib } from "./ui";
import { useWarningStore } from "./WarningStore";

const SOURCE: Record<ActivationSource, string> = { manual: "Manual", automatic: "Otomatis", shadow: "Shadow" };
const RESULT: Record<ActivationResult, { label: string; cls: string }> = {
  success: { label: "Berhasil", cls: "bg-emerald-400/15 text-emerald-300" },
  failed: { label: "Gagal", cls: "bg-red-500/15 text-red-300" },
  stopped: { label: "Dihentikan", cls: "bg-amber-400/15 text-amber-300" },
  dry_run: { label: "Dry-run", cls: "bg-slate-400/15 text-slate-300" },
};
const MODE = { siren: "Sirine", speaker: "Speaker", both: "Sirine + speaker" } as const;

export function ActivationHistoryPanel() {
  const { history } = useWarningStore();
  return (
    <Panel title="Riwayat aktivasi" description="Manual, otomatis, dan pemicu mode shadow beserta alasan dan hasilnya." badge={<IntegrationBadge kind="simulated" />}>
      <ul className="flex flex-col gap-2">
        {history.map((h) => (
          <li key={h.id} className="grid gap-2 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-4 md:grid-cols-[180px_minmax(0,1fr)_auto] md:items-center">
            <div>
              <p className="text-sm font-semibold text-[var(--color-text)]">{formatWib(h.at)}</p>
              <p className="text-xs text-[var(--color-text-muted)]">{SOURCE[h.source]} · {MODE[h.mode]}</p>
            </div>
            <div className="min-w-0">
              <p className="text-sm text-[var(--color-text)]"><span className="text-[var(--color-text-muted)]">Pemicu:</span> {h.trigger}</p>
              <p className="text-xs text-[var(--color-text-muted)]">{h.presetName ? `${h.presetName} · ` : ""}{h.detail}{h.durationSec ? ` · ${formatSec(h.durationSec)}` : ""}</p>
            </div>
            <span className={`justify-self-start rounded-full px-2.5 py-1 text-xs font-semibold md:justify-self-end ${RESULT[h.result].cls}`}>{RESULT[h.result].label}</span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
