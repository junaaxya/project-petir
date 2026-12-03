"use client";

import { useState } from "react";
import { Icon } from "@/components/common/Icon";
import type { AutoAlertSettings } from "@/lib/warning/types";
import { Field, IntegrationBadge, Panel, RangeField, btnGhost, btnPrimary, inputCls } from "./ui";
import { useWarningStore } from "./WarningStore";

function Toggle({ id, checked, onChange, disabled, label, description }: { id: string; checked: boolean; onChange: (value: boolean) => void; disabled?: boolean; label: string; description: string }) {
  return (
    <div className={`flex items-start justify-between gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-4 ${disabled ? "opacity-60" : ""}`}>
      <div><label htmlFor={id} className="text-sm font-semibold text-[var(--color-text)]">{label}</label><p className="mt-1 text-xs leading-5 text-[var(--color-text-muted)]">{description}</p></div>
      <button id={id} type="button" role="switch" aria-checked={checked} disabled={disabled} onClick={() => onChange(!checked)} className={`relative h-7 w-12 shrink-0 rounded-full transition disabled:cursor-not-allowed ${checked ? "bg-accent" : "bg-white/15"}`}><span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-6" : "left-1"}`} /></button>
    </div>
  );
}

function AutoAlertEditor({ auto }: { auto: AutoAlertSettings }) {
  const { setAuto, presets } = useWarningStore();
  const [draft, setDraft] = useState<AutoAlertSettings>(auto);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dirty = JSON.stringify(draft) !== JSON.stringify(auto);
  const change = (patch: Partial<AutoAlertSettings>) => { setDraft({ ...draft, ...patch }); setSaved(false); };

  return (
    <Panel title="Peringatan otomatis" description="Pengaturan tersimpan di backend; aktuasi otomatis tetap nonaktif." badge={<IntegrationBadge kind="live" />}>
      <div className="mb-5 flex gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 p-4 text-sm text-amber-100">
        <Icon name="alert" className="mt-0.5 h-5 w-5 shrink-0 text-amber-300" />
        <div><p className="font-semibold">Terkunci: command perangkat dinonaktifkan</p><p className="mt-1 text-amber-100/80">Pengaturan dapat disimpan, tetapi status <em>enabled</em> selalu dipaksa nonaktif oleh panel. Validasi tersimpan: <strong>{draft.validationStatus}</strong>.</p></div>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        <Toggle id="auto-enabled" checked={false} disabled onChange={() => undefined} label="Status peringatan otomatis: Nonaktif" description="Dibuka setelah validasi sensor dan persetujuan tertulis." />
        <Toggle id="auto-shadow" checked={draft.shadowMode} onChange={(value) => change({ shadowMode: value })} label="Mode shadow / dry-run" description="Simpan konfigurasi shadow tanpa mengaktifkan FORT atau speaker." />
      </div>

      <div className="mt-5 grid gap-5 md:grid-cols-2">
        <RangeField id="auto-radius" label="Radius pemicu" value={draft.radiusKm} min={1} max={40} unit=" km" onChange={(value) => change({ radiusKm: value })} />
        <RangeField id="auto-cooldown" label="Cooldown antarperingatan" value={draft.cooldownMin} min={5} max={120} unit=" mnt" onChange={(value) => change({ cooldownMin: value })} />
        <RangeField id="auto-volume" label="Volume peringatan" value={draft.volume} min={0} max={100} unit="%" onChange={(value) => change({ volume: value })} />
        <Field label="Preset audio" htmlFor="auto-preset"><select id="auto-preset" value={draft.presetId ?? ""} onChange={(event) => change({ presetId: event.target.value || null })} className={inputCls}><option value="">Belum dipilih</option>{presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}</select></Field>
      </div>
      <p className="mt-3 text-xs text-[var(--color-text-muted)]">AS3935 memperkirakan jarak badai hingga sekitar 40 km dalam kelompok jarak, bukan nilai presisi.</p>

      <div className="mt-6 flex flex-col-reverse gap-2 border-t border-[var(--color-border)] pt-4 sm:flex-row sm:items-center sm:justify-end">
        {saved ? <span className="text-sm text-emerald-300 sm:mr-auto">Tersimpan di backend</span> : null}
        {error ? <span className="text-sm text-red-300 sm:mr-auto">{error}</span> : null}
        <button type="button" className={btnGhost} disabled={!dirty} onClick={() => setDraft(auto)}>Batalkan</button>
        <button type="button" className={btnPrimary} disabled={!dirty || busy} onClick={() => { setBusy(true); setError(null); void setAuto({ ...draft, enabled: false }).then(() => setSaved(true)).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Gagal menyimpan pengaturan.")).finally(() => setBusy(false)); }}>{busy ? "Menyimpan…" : "Simpan pengaturan"}</button>
      </div>
    </Panel>
  );
}

export function AutoAlertPanel() {
  const { auto } = useWarningStore();
  return <AutoAlertEditor key={JSON.stringify(auto)} auto={auto} />;
}
