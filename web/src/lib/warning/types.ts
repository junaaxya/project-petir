import type {
  WarningActivationItem,
  WarningAudioCategory,
  WarningAudioFormat,
  WarningAutoSettings,
  WarningDeviceHealth,
  WarningFortMode,
  WarningMode,
  WarningResult,
  WarningSource,
  WarningValidationStatus,
} from "@contracts";

export type ActivationMode = WarningMode;
export type AudioCategory = WarningAudioCategory;
export type FortMode = WarningFortMode;
export type ActivationSource = WarningSource;
export type ActivationResult = WarningResult;
export type DeviceHealth = WarningDeviceHealth;
export type ValidationStatus = WarningValidationStatus;

export interface AudioAsset {
  id: string;
  name: string;
  category: AudioCategory;
  fileName: string;
  format: WarningAudioFormat;
  sizeBytes: number;
  durationSec: number | null;
  uploadedAt: string;
  active: boolean;
  sha256: string;
  src: string | null;
}

export type SequenceStep =
  | { id: string; kind: "fort"; state: "on" | "off" }
  | { id: string; kind: "audio"; audioId: string | null; durationSec: number | null }
  | { id: string; kind: "pause"; durationSec: number };

export interface WarningPreset {
  id: string;
  name: string;
  volume: number;
  fortMode: FortMode;
  steps: SequenceStep[];
  active: boolean;
  updatedAt: string;
  description?: string;
}

export type AutoAlertSettings = WarningAutoSettings;
export type ActivationRecord = WarningActivationItem;

export interface DeviceState {
  id: string;
  name: string;
  detail: string;
  health: DeviceHealth;
  updatedAt: string | null;
}
