"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SEED_ACTIVATIONS, SEED_AUTO_SETTINGS, seedAudio, seedPresets } from "@/lib/warning/mockData";
import { synthAlarmWav } from "@/lib/warning/tone";
import type { ActivationMode, ActivationRecord, AudioAsset, AutoAlertSettings, SequenceStep, WarningPreset } from "@/lib/warning/types";

export interface RunPhase {
  label: string;
  durationSec: number;
  fort: boolean;
  speaker: boolean;
}

export interface SimulatedRun {
  title: string;
  mode: ActivationMode;
  volume: number;
  presetName: string | null;
  phases: RunPhase[];
  startedAt: number;
  elapsedSec: number;
  totalSec: number;
}

interface WarningStore {
  audios: AudioAsset[];
  presets: WarningPreset[];
  auto: AutoAlertSettings;
  history: ActivationRecord[];
  run: SimulatedRun | null;
  upsertAudio: (audio: AudioAsset) => void;
  removeAudio: (id: string) => void;
  setActiveAudio: (id: string) => void;
  savePreset: (preset: WarningPreset) => void;
  setAuto: (next: AutoAlertSettings) => void;
  startRun: (input: Omit<SimulatedRun, "startedAt" | "elapsedSec" | "totalSec">) => void;
  stopRun: () => void;
}

const Ctx = createContext<WarningStore | null>(null);

export function audioDuration(audios: AudioAsset[], step: Extract<SequenceStep, { kind: "audio" }>): number {
  if (step.durationSec != null) return step.durationSec;
  return audios.find((a) => a.id === step.audioId)?.durationSec ?? 0;
}

export function phasesForPreset(preset: WarningPreset, audios: AudioAsset[]): RunPhase[] {
  let fort = false;
  const phases: RunPhase[] = [];
  for (const step of preset.steps) {
    if (step.kind === "fort") {
      fort = preset.fortMode !== "off" && step.state === "on";
      continue;
    }
    if (step.kind === "pause") {
      phases.push({ label: "Jeda", durationSec: step.durationSec, fort, speaker: false });
      continue;
    }
    const audio = audios.find((a) => a.id === step.audioId);
    const isAlarm = audio?.category === "opening" || audio?.category === "closing";
    const phaseFort = preset.fortMode === "whole_sequence" ? fort : preset.fortMode === "alarm_only" ? fort && isAlarm : false;
    phases.push({ label: audio?.name ?? "Audio belum dipilih", durationSec: audioDuration(audios, step), fort: phaseFort, speaker: true });
  }
  return phases;
}

function seedAudioWithTones(): AudioAsset[] {
  return seedAudio().map((a) =>
    a.category === "opening" ? { ...a, src: synthAlarmWav(3, 700, 1300) } : a.category === "closing" ? { ...a, src: synthAlarmWav(3, 1300, 600, 1) } : a,
  );
}

export function WarningStoreProvider({ children }: { children: ReactNode }) {
  const [audios, setAudios] = useState<AudioAsset[]>(seedAudioWithTones);
  const [presets, setPresets] = useState<WarningPreset[]>(seedPresets);
  const [auto, setAuto] = useState<AutoAlertSettings>(SEED_AUTO_SETTINGS);
  const [history, setHistory] = useState<ActivationRecord[]>(SEED_ACTIVATIONS);
  const [run, setRun] = useState<SimulatedRun | null>(null);
  const runRef = useRef<SimulatedRun | null>(null);

  const finishRun = useCallback((result: ActivationRecord["result"], elapsed: number) => {
    const current = runRef.current;
    if (!current) return;
    runRef.current = null;
    setRun(null);
    setHistory((h) => [
      {
        id: `sim-${Date.now()}`,
        at: new Date().toISOString(),
        source: "manual",
        mode: current.mode,
        presetName: current.presetName,
        trigger: `${current.title} (simulasi)`,
        result,
        detail: result === "stopped" ? `Dihentikan pada detik ke-${Math.round(elapsed)}.` : "Simulasi selesai, tidak ada perintah ke perangkat.",
        durationSec: Math.round(elapsed),
      },
      ...h,
    ]);
  }, []);

  useEffect(() => {
    if (!run) return;
    const timer = window.setInterval(() => {
      const current = runRef.current;
      if (!current) return;
      const elapsed = (Date.now() - current.startedAt) / 1000;
      if (elapsed >= current.totalSec) {
        finishRun("success", current.totalSec);
        return;
      }
      const next = { ...current, elapsedSec: elapsed };
      runRef.current = next;
      setRun(next);
    }, 250);
    return () => window.clearInterval(timer);
  }, [run, finishRun]);

  const value = useMemo<WarningStore>(
    () => ({
      audios,
      presets,
      auto,
      history,
      run,
      upsertAudio: (audio) => setAudios((list) => (list.some((a) => a.id === audio.id) ? list.map((a) => (a.id === audio.id ? audio : a)) : [audio, ...list])),
      removeAudio: (id) => setAudios((list) => list.filter((a) => a.id !== id)),
      setActiveAudio: (id) =>
        setAudios((list) => {
          const target = list.find((a) => a.id === id);
          if (!target) return list;
          return list.map((a) => (a.category === target.category ? { ...a, active: a.id === id } : a));
        }),
      savePreset: (preset) => setPresets((list) => list.map((p) => (p.id === preset.id ? preset : p))),
      setAuto,
      startRun: (input) => {
        const totalSec = input.phases.reduce((sum, p) => sum + p.durationSec, 0);
        const next = { ...input, startedAt: Date.now(), elapsedSec: 0, totalSec: Math.max(totalSec, 1) };
        runRef.current = next;
        setRun(next);
      },
      stopRun: () => finishRun("stopped", runRef.current?.elapsedSec ?? 0),
    }),
    [audios, presets, auto, history, run, finishRun],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWarningStore(): WarningStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("WarningStoreProvider is missing");
  return ctx;
}

export function currentPhase(run: SimulatedRun): RunPhase | null {
  let t = 0;
  for (const phase of run.phases) {
    t += phase.durationSec;
    if (run.elapsedSec < t) return phase;
  }
  return null;
}
