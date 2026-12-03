"use client";

import { useState } from "react";
import { AUDIO_CATEGORY_LABEL } from "@/lib/warning/config";
import type { FortMode, SequenceStep, WarningPreset } from "@/lib/warning/types";
import { Field, IntegrationBadge, Panel, RangeField, btnGhost, btnPrimary, formatSec, inputCls } from "./ui";
import { phasesForPreset, useWarningStore } from "./WarningStore";

const FORT_MODES: { value: FortMode; label: string }[] = [
  { value: "whole_sequence", label: "FORT menyala sepanjang urutan" },
  { value: "alarm_only", label: "FORT hanya saat alarm pembuka/penutup" },
  { value: "off", label: "FORT tidak dinyalakan" },
];

function newId() {
  return `st-${Date.now()}-${Math.round(Math.random() * 1000)}`;
}

function PresetEditor({ preset }: { preset: WarningPreset }) {
  const { audios, savePreset } = useWarningStore();
  const [draft, setDraft] = useState<WarningPreset>(preset);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(preset);
  const phases = phasesForPreset(draft, audios);
  const total = phases.reduce((s, p) => s + p.durationSec, 0);

  const update = (steps: SequenceStep[]) => { setDraft({ ...draft, steps }); setSaved(false); };
  const move = (i: number, d: -1 | 1) => {
    const next = [...draft.steps];
    const j = i + d;
    if (j < 0 || j >= next.length) return;
    [next[i], next[j]] = [next[j], next[i]];
    update(next);
  };
  const patch = (i: number, step: SequenceStep) => update(draft.steps.map((s, k) => (k === i ? step : s)));

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-2">
        <Field label="Mode aktivasi FORT" htmlFor="fort-mode">
          <select id="fort-mode" value={draft.fortMode} onChange={(e) => { setDraft({ ...draft, fortMode: e.target.value as FortMode }); setSaved(false); }} className={inputCls}>
            {FORT_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
          </select>
        </Field>
        <RangeField id="preset-volume" label="Volume" value={draft.volume} min={0} max={100} unit="%" onChange={(v) => { setDraft({ ...draft, volume: v }); setSaved(false); }} />
      </div>

      <ol className="flex flex-col gap-2">
        {draft.steps.map((step, i) => (
          <li key={step.id} className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-3 sm:flex-row sm:items-center">
            <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-white/5 font-mono text-sm text-[var(--color-text-muted)]">{i + 1}</span>
            <div className="grid min-w-0 flex-1 gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
              {step.kind === "fort" ? (
                <select aria-label={`Langkah ${i + 1}: FORT`} value={step.state} onChange={(e) => patch(i, { ...step, state: e.target.value as "on" | "off" })} className={inputCls}>
                  <option value="on">Nyalakan kedua FORT</option>
                  <option value="off">Matikan kedua FORT</option>
                </select>
              ) : step.kind === "pause" ? (
                <label className="flex items-center gap-2 text-sm text-[var(--color-text)]">Jeda
                  <input type="number" min={1} max={60} value={step.durationSec} onChange={(e) => patch(i, { ...step, durationSec: Number(e.target.value) })} className={`${inputCls} w-24`} aria-label={`Langkah ${i + 1}: durasi jeda`} /> detik
                </label>
              ) : (
                <select aria-label={`Langkah ${i + 1}: audio`} value={step.audioId ?? ""} onChange={(e) => patch(i, { ...step, audioId: e.target.value || null })} className={inputCls}>
                  <option value="">— Pilih audio —</option>
                  {audios.map((a) => <option key={a.id} value={a.id}>{AUDIO_CATEGORY_LABEL[a.category]}: {a.name}</option>)}
                </select>
              )}
              {step.kind === "audio" ? (
                <div className="flex items-center gap-2">
                  <select aria-label={`Langkah ${i + 1}: durasi`} value={step.durationSec == null ? "full" : "fixed"} onChange={(e) => patch(i, { ...step, durationSec: e.target.value === "full" ? null : 3 })} className={`${inputCls} w-auto min-w-[160px]`}>
                    <option value="full">Sampai selesai</option>
                    <option value="fixed">Durasi tetap</option>
                  </select>
                  {step.durationSec != null ? <input type="number" min={1} max={180} value={step.durationSec} onChange={(e) => patch(i, { ...step, durationSec: Number(e.target.value) })} className={`${inputCls} w-20`} aria-label={`Langkah ${i + 1}: detik`} /> : null}
                </div>
              ) : null}
            </div>
            <div className="flex gap-1">
              <button type="button" className={btnGhost} onClick={() => move(i, -1)} disabled={i === 0} aria-label={`Naikkan langkah ${i + 1}`}>↑</button>
              <button type="button" className={btnGhost} onClick={() => move(i, 1)} disabled={i === draft.steps.length - 1} aria-label={`Turunkan langkah ${i + 1}`}>↓</button>
              <button type="button" className={`${btnGhost} hover:text-red-300`} onClick={() => update(draft.steps.filter((_, k) => k !== i))} aria-label={`Hapus langkah ${i + 1}`}>✕</button>
            </div>
          </li>
        ))}
      </ol>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnGhost} onClick={() => update([...draft.steps, { id: newId(), kind: "fort", state: "on" }])}>+ FORT</button>
        <button type="button" className={btnGhost} onClick={() => update([...draft.steps, { id: newId(), kind: "audio", audioId: null, durationSec: null }])}>+ Audio</button>
        <button type="button" className={btnGhost} onClick={() => update([...draft.steps, { id: newId(), kind: "pause", durationSec: 2 }])}>+ Jeda</button>
      </div>

      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-[var(--color-text-muted)]">Pratinjau linimasa · {formatSec(total)}</p>
        <div className="flex h-12 overflow-hidden rounded-xl border border-[var(--color-border)]">
          {phases.length && total > 0 ? phases.map((p, k) => (
            <div key={k} title={`${p.label} · ${formatSec(p.durationSec)}`} style={{ flexGrow: Math.max(p.durationSec, 0.5) }} className={`flex min-w-0 flex-col justify-center border-r border-black/30 px-2 text-[11px] last:border-r-0 ${p.fort ? "bg-red-500/30 text-red-100" : p.speaker ? "bg-sky-500/25 text-sky-100" : "bg-white/5 text-[var(--color-text-muted)]"}`}>
              <span className="truncate font-semibold">{p.label}</span>
              <span className="truncate opacity-75">{p.fort ? "FORT + " : ""}{p.speaker ? "speaker" : "senyap"}</span>
            </div>
          )) : <p className="m-auto text-xs text-[var(--color-text-muted)]">Tambahkan langkah audio.</p>}
        </div>
        <p className="mt-2 flex gap-4 text-[11px] text-[var(--color-text-muted)]"><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-red-500/60" />FORT menyala</span><span><span className="mr-1 inline-block h-2 w-2 rounded-sm bg-sky-500/60" />Speaker saja</span></p>
      </div>

      <div className="flex flex-col-reverse gap-2 border-t border-[var(--color-border)] pt-4 sm:flex-row sm:items-center sm:justify-end">
        {saved ? <span className="text-sm text-emerald-300 sm:mr-auto">Tersimpan di backend</span> : null}
        {error ? <span className="text-sm text-red-300 sm:mr-auto">{error}</span> : null}
        <button type="button" className={btnGhost} disabled={!dirty} onClick={() => setDraft(preset)}>Batalkan perubahan</button>
        <button type="button" className={btnPrimary} disabled={!dirty || busy || total <= 0} onClick={() => { setBusy(true); setError(null); void savePreset(draft).then(() => setSaved(true)).catch((cause: unknown) => setError(cause instanceof Error ? cause.message : "Gagal menyimpan preset.")).finally(() => setBusy(false)); }}>{busy ? "Menyimpan…" : "Simpan preset"}</button>
      </div>
    </div>
  );
}

export function SequencePanel() {
  const { presets, audios, savePreset } = useWarningStore();
  const [selected, setSelected] = useState(presets[0]?.id ?? "");
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const effectiveSelected = presets.some((preset) => preset.id === selected) ? selected : presets[0]?.id ?? "";
  const preset = presets.find((item) => item.id === effectiveSelected);
  const createPreset = async () => {
    const audio = audios[0];
    if (!audio) return;
    setCreating(true);
    setCreateError(null);
    try {
      await savePreset({
        id: `preset-${Date.now()}`,
        name: "Preset peringatan",
        volume: 80,
        fortMode: "off",
        steps: [{ id: `audio-${Date.now()}`, kind: "audio", audioId: audio.id, durationSec: null }],
        active: true,
        updatedAt: new Date().toISOString(),
      });
    } catch (cause) {
      setCreateError(cause instanceof Error ? cause.message : "Gagal membuat preset.");
    } finally {
      setCreating(false);
    }
  };
  return (
    <Panel title="Urutan & preset" description="Preset tersimpan di backend. Menyimpan preset tidak menjalankan perangkat." badge={<IntegrationBadge kind="live" />}>
      <div className="mb-5 flex flex-wrap gap-2" role="tablist" aria-label="Preset">
        {presets.map((p) => (
          <button key={p.id} type="button" role="tab" aria-selected={p.id === effectiveSelected} onClick={() => setSelected(p.id)} className={`min-h-11 rounded-xl px-3 py-2 text-sm font-medium transition ${p.id === effectiveSelected ? "bg-accent text-slate-950" : "border border-[var(--color-border)] text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}>
            {p.name}
          </button>
        ))}
        <button type="button" className={btnGhost} disabled={!audios.length || creating} onClick={() => void createPreset()}>{creating ? "Membuat…" : "+ Preset baru"}</button>
      </div>
      {createError ? <p role="alert" className="mb-3 text-sm text-red-300">{createError}</p> : null}
      {preset ? <PresetEditor key={preset.id} preset={preset} /> : <p className="rounded-xl border border-[var(--color-border)] p-4 text-sm text-[var(--color-text-muted)]">{audios.length ? "Belum ada preset tersimpan. Gunakan tombol “Preset baru”." : "Belum ada preset tersimpan. Unggah audio terlebih dahulu sebelum menyusun preset."}</p>}
    </Panel>
  );
}
