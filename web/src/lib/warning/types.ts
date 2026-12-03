export type ActivationMode = "siren" | "speaker" | "both";

export type AudioCategory = "opening" | "danger" | "test" | "closing" | "announcement";

export interface AudioAsset {
  id: string;
  name: string;
  category: AudioCategory;
  fileName: string;
  format: "wav" | "mp3";
  sizeBytes: number;
  durationSec: number | null;
  uploadedAt: string;
  active: boolean;
  src: string | null;
}

export type SequenceStep =
  | { id: string; kind: "fort"; state: "on" | "off" }
  | { id: string; kind: "audio"; audioId: string | null; durationSec: number | null }
  | { id: string; kind: "pause"; durationSec: number };

export type FortMode = "whole_sequence" | "alarm_only" | "off";

export interface WarningPreset {
  id: string;
  name: string;
  purpose: "lightning" | "test" | "announcement";
  description: string;
  volume: number;
  fortMode: FortMode;
  steps: SequenceStep[];
}

export interface AutoAlertSettings {
  enabled: boolean;
  shadowMode: boolean;
  radiusKm: number;
  cooldownMin: number;
  volume: number;
  presetId: string;
}

export type ActivationSource = "manual" | "automatic" | "shadow";
export type ActivationResult = "success" | "failed" | "stopped" | "dry_run";

export interface ActivationRecord {
  id: string;
  at: string;
  source: ActivationSource;
  mode: ActivationMode;
  presetName: string | null;
  trigger: string;
  result: ActivationResult;
  detail: string;
  durationSec: number;
}

export type DeviceHealth = "ready" | "active" | "fault" | "unknown";

export interface DeviceState {
  id: string;
  name: string;
  detail: string;
  health: DeviceHealth;
}
