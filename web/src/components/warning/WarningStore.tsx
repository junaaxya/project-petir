"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  deleteWarningAudio,
  getWarningActivations,
  getWarningAudio,
  getWarningAutoSettings,
  getWarningPresets,
  patchWarningAudio,
  putWarningAutoSettings,
  putWarningPreset,
  replaceWarningAudio,
  uploadWarningAudio,
} from "@/lib/api";
import { DEFAULT_NODE_ID } from "@/lib/station";
import type {
  ActivationRecord,
  AudioAsset,
  AudioCategory,
  AutoAlertSettings,
  SequenceStep,
  WarningPreset,
} from "@/lib/warning/types";

interface WarningStore {
  audios: AudioAsset[];
  presets: WarningPreset[];
  auto: AutoAlertSettings;
  history: ActivationRecord[];
  isLoading: boolean;
  error: unknown;
  refresh: () => Promise<void>;
  uploadAudio: (name: string, category: AudioCategory, file: File) => Promise<void>;
  replaceAudio: (id: string, file: File) => Promise<void>;
  renameAudio: (id: string, name: string) => Promise<void>;
  removeAudio: (id: string) => Promise<void>;
  setActiveAudio: (id: string) => Promise<void>;
  savePreset: (preset: WarningPreset) => Promise<void>;
  setAuto: (next: AutoAlertSettings) => Promise<void>;
}

const Ctx = createContext<WarningStore | null>(null);
const FALLBACK_AUTO: AutoAlertSettings = {
  enabled: false,
  shadowMode: true,
  radiusKm: 20,
  cooldownMin: 10,
  volume: 80,
  presetId: null,
  validationStatus: "pending",
};

function mapAudio(item: Awaited<ReturnType<typeof getWarningAudio>>[number]): AudioAsset {
  return { ...item, src: null };
}

function mapPreset(item: Awaited<ReturnType<typeof getWarningPresets>>[number]): WarningPreset {
  return {
    ...item,
    steps: item.steps.map((step, index) => ({ ...step, id: `${item.id}-${index}` })),
  };
}

export function audioDuration(audios: AudioAsset[], step: Extract<SequenceStep, { kind: "audio" }>): number {
  if (step.durationSec != null) return step.durationSec;
  return audios.find((a) => a.id === step.audioId)?.durationSec ?? 0;
}

export interface PreviewPhase {
  label: string;
  durationSec: number;
  fort: boolean;
  speaker: boolean;
}

export function phasesForPreset(preset: WarningPreset, audios: AudioAsset[]): PreviewPhase[] {
  let fort = false;
  const phases: PreviewPhase[] = [];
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

export function WarningStoreProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const audioQuery = useQuery({ queryKey: ["warning", "audio"], queryFn: getWarningAudio });
  const presetQuery = useQuery({ queryKey: ["warning", "presets"], queryFn: getWarningPresets });
  const autoQuery = useQuery({ queryKey: ["warning", "auto", DEFAULT_NODE_ID], queryFn: () => getWarningAutoSettings(DEFAULT_NODE_ID) });
  const historyQuery = useQuery({
    queryKey: ["warning", "activations", DEFAULT_NODE_ID],
    queryFn: () => getWarningActivations(DEFAULT_NODE_ID),
    refetchInterval: 30_000,
  });

  const invalidate = async (...parts: string[]) => {
    await queryClient.invalidateQueries({ queryKey: ["warning", ...parts] });
  };

  const value = useMemo<WarningStore>(() => ({
    audios: (audioQuery.data ?? []).map(mapAudio),
    presets: (presetQuery.data ?? []).map(mapPreset),
    auto: autoQuery.data ?? FALLBACK_AUTO,
    history: historyQuery.data?.items ?? [],
    isLoading: audioQuery.isLoading || presetQuery.isLoading || autoQuery.isLoading || historyQuery.isLoading,
    error: audioQuery.error ?? presetQuery.error ?? autoQuery.error ?? historyQuery.error,
    refresh: async () => {
      await queryClient.invalidateQueries({ queryKey: ["warning"] });
    },
    uploadAudio: async (name, category, file) => {
      await uploadWarningAudio(name, category, file);
      await invalidate("audio");
    },
    replaceAudio: async (id, file) => {
      await replaceWarningAudio(id, file);
      await invalidate("audio");
    },
    renameAudio: async (id, name) => {
      await patchWarningAudio(id, { name });
      await invalidate("audio");
    },
    removeAudio: async (id) => {
      await deleteWarningAudio(id);
      await invalidate("audio");
    },
    setActiveAudio: async (id) => {
      await patchWarningAudio(id, { active: true });
      await invalidate("audio");
    },
    savePreset: async (preset) => {
      const steps = preset.steps.map((step) => {
        if (step.kind === "fort") return { kind: step.kind, state: step.state };
        if (step.kind === "pause") return { kind: step.kind, durationSec: step.durationSec };
        return { kind: step.kind, audioId: step.audioId, durationSec: step.durationSec };
      }).filter((step) => step.kind !== "audio" || Boolean(step.audioId));
      await putWarningPreset(preset.id, {
        name: preset.name,
        volume: preset.volume,
        fortMode: preset.fortMode,
        steps: steps as Parameters<typeof putWarningPreset>[1]["steps"],
      });
      await invalidate("presets");
    },
    setAuto: async (next) => {
      await putWarningAutoSettings(DEFAULT_NODE_ID, { ...next, enabled: false });
      await invalidate("auto", DEFAULT_NODE_ID);
    },
  // Query objects expose stable primitive/data fields listed below.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [audioQuery.data, audioQuery.error, audioQuery.isLoading, presetQuery.data, presetQuery.error, presetQuery.isLoading, autoQuery.data, autoQuery.error, autoQuery.isLoading, historyQuery.data, historyQuery.error, historyQuery.isLoading, queryClient]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useWarningStore(): WarningStore {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("WarningStoreProvider is missing");
  return ctx;
}
