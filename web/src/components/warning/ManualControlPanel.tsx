"use client";

import { useState } from "react";
import { Icon, type IconName } from "@/components/common/Icon";
import { MANUAL_LIMITS } from "@/lib/warning/mockData";
import type { ActivationMode } from "@/lib/warning/types";
import { ConfirmDialog, Field, IntegrationBadge, Panel, RangeField, btnDanger, btnPrimary, formatSec, inputCls } from "./ui";
import { currentPhase, phasesForPreset, useWarningStore, type RunPhase } from "./WarningStore";

const MODES: { value: ActivationMode; label: string; detail: string; icon: IconName }[] = [
  { value: "siren", label: "Sirine saja", detail: "Kedua FORT menyala bersamaan", icon: "siren" },
  { value: "speaker", label: "Speaker saja", detail: "Putar audio lewat NSH-90", icon: "wave" },
  { value: "both", label: "Sirine + speaker", detail: "Jalankan urutan preset", icon: "alert" },
];

export function ManualControlPanel() {
  const { audios, presets, run, startRun, stopRun } = useWarningStore();
  const [mode, setMode] = useState<ActivationMode>("both");
  const [sirenSec, setSirenSec] = useState(5);
  const [volume, setVolume] = useState(80);
  const [audioId, setAudioId] = useState(audios.find((a) => a.category === "announcement")?.id ?? audios[0]?.id ?? "");
  const [presetId, setPresetId] = useState(presets[0]?.id ?? "");
  const [confirming, setConfirming] = useState(false);

  const preset = presets.find((p) => p.id === presetId) ?? null;
  const audio = audios.find((a) => a.id === audioId) ?? null;

  const phases: RunPhase[] =
    mode === "siren"
      ? [{ label: "Sirine FORT", durationSec: sirenSec, fort: true, speaker: false }]
      : mode === "speaker"
        ? [{ label: audio?.name ?? "Audio", durationSec: audio?.durationSec ?? 0, fort: false, speaker: true }]
        : preset
          ? phasesForPreset(preset, audios)
          : [];
  const total = phases.reduce((s, p) => s + p.durationSec, 0);
  const sirenValid = sirenSec >= MANUAL_LIMITS.sirenDurationSec.min && sirenSec <= MANUAL_LIMITS.sirenDurationSec.max;
  const canStart = !run && total > 0 && (mode !== "siren" || sirenValid);
  const modeLabel = MODES.find((m) => m.value === mode)?.label ?? "";

  const phase = run ? currentPhase(run) : null;
  const progress = run ? Math.min(100, (run.elapsedSec / run.totalSec) * 100) : 0;

  return (
    <Panel title="Kontrol manual" description="Aktifkan peringatan secara langsung dari panel admin." badge={<IntegrationBadge kind="simulated" />}>
      <fieldset disabled={Boolean(run)} className="flex flex-col gap-5 disabled:opacity-60">
        <legend className="sr-only">Mode aktivasi</legend>
        <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Mode aktivasi">
          {MODES.map((m) => {
            const active = mode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setMode(m.value)}
                className={`flex items-start gap-3 rounded-xl border p-3 text-left transition ${active ? "border-accent bg-accent/10" : "border-[var(--color-border)] hover:border-white/20"}`}
              >
                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-lg ${active ? "bg-accent text-slate-950" : "bg-white/5 text-[var(--color-text-muted)]"}`}><Icon name={m.icon} className="h-[18px] w-[18px]" /></span>
                <span>
                  <span className="block text-sm font-semibold text-[var(--color-text)]">{m.label}</span>
                  <span className="block text-xs text-[var(--color-text-muted)]">{m.detail}</span>
                </span>
              </button>
            );
          })}
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {mode === "siren" ? (
            <Field label="Durasi sirine (detik)" htmlFor="siren-sec" hint={`${MANUAL_LIMITS.sirenDurationSec.min}–${MANUAL_LIMITS.sirenDurationSec.max} detik. Kedua FORT memakai satu relay sehingga selalu menyala bersamaan.`}>
              <input id="siren-sec" type="number" min={MANUAL_LIMITS.sirenDurationSec.min} max={MANUAL_LIMITS.sirenDurationSec.max} value={sirenSec} onChange={(e) => setSirenSec(Number(e.target.value))} className={inputCls} aria-invalid={!sirenValid} />
            </Field>
          ) : null}
          {mode === "speaker" ? (
            <Field label="Audio" htmlFor="manual-audio">
              <select id="manual-audio" value={audioId} onChange={(e) => setAudioId(e.target.value)} className={inputCls}>
                {audios.map((a) => <option key={a.id} value={a.id}>{a.name} ({formatSec(a.durationSec)})</option>)}
              </select>
            </Field>
          ) : null}
          {mode === "both" ? (
            <Field label="Preset urutan" htmlFor="manual-preset" hint={preset?.description}>
              <select id="manual-preset" value={presetId} onChange={(e) => setPresetId(e.target.value)} className={inputCls}>
                {presets.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
          ) : null}
          {mode !== "siren" ? <RangeField id="manual-volume" label="Volume speaker" value={volume} min={0} max={100} unit="%" onChange={setVolume} /> : null}
        </div>
      </fieldset>

      <div className="mt-6 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-4">
        {run ? (
          <div className="flex flex-col gap-3" role="status" aria-live="polite">
            <div className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-2 text-sm font-semibold text-red-300"><span className="h-2.5 w-2.5 animate-pulse rounded-full bg-red-400" />Berjalan (simulasi): {phase?.label ?? "Menyelesaikan"}</span>
              <span className="font-mono text-sm tabular-nums text-[var(--color-text)]">{formatSec(run.elapsedSec)} / {formatSec(run.totalSec)}</span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-white/10"><div className="h-full rounded-full bg-red-400 transition-[width] duration-200" style={{ width: `${progress}%` }} /></div>
            <button type="button" onClick={stopRun} className={btnDanger}>Hentikan sekarang</button>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[var(--color-text-muted)]">Total durasi: <span className="font-semibold text-[var(--color-text)]">{formatSec(total)}</span> · {phases.length} tahap</p>
            <button type="button" disabled={!canStart} onClick={() => setConfirming(true)} className={btnPrimary}>
              <Icon name="bolt" className="h-4 w-4" /> Mulai peringatan
            </button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="Aktifkan peringatan?"
        confirmLabel="Ya, mulai simulasi"
        danger
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          startRun({ title: modeLabel, mode, volume, presetName: mode === "both" ? preset?.name ?? null : null, phases });
        }}
      >
        <p>Mode <strong className="text-[var(--color-text)]">{modeLabel}</strong> selama sekitar <strong className="text-[var(--color-text)]">{formatSec(total)}</strong>{mode !== "siren" ? `, volume ${volume}%` : ""}.</p>
        <p className="mt-2 rounded-lg border border-fuchsia-400/30 bg-fuchsia-400/10 px-3 py-2 text-fuchsia-200">Ini simulasi. Tidak ada perintah yang dikirim ke perangkat di lapangan.</p>
      </ConfirmDialog>
    </Panel>
  );
}
