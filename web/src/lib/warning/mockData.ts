import type { ActivationRecord, AudioAsset, AudioCategory, AutoAlertSettings, DeviceState, WarningPreset } from "./types";

export const AUDIO_CATEGORY_LABEL: Record<AudioCategory, string> = {
  opening: "Alarm pembuka",
  danger: "Narasi bahaya petir",
  test: "Narasi pengujian",
  closing: "Alarm penutup",
  announcement: "Pengumuman tambahan",
};

export const AUDIO_LIMITS = {
  maxBytes: 10 * 1024 * 1024,
  maxDurationSec: 180,
  extensions: ["wav", "mp3"] as const,
  mimeTypes: ["audio/wav", "audio/x-wav", "audio/wave", "audio/mpeg", "audio/mp3"],
};

export const MANUAL_LIMITS = {
  sirenDurationSec: { min: 1, max: 60 },
  volume: { min: 0, max: 100 },
};

export function seedAudio(): AudioAsset[] {
  return [
    { id: "a-open", name: "Alarm pembuka standar", category: "opening", fileName: "alarm_pembuka.wav", format: "wav", sizeBytes: 96_044, durationSec: 3, uploadedAt: "2026-11-20T02:10:00Z", active: true, src: null },
    { id: "a-danger", name: "Narasi bahaya petir", category: "danger", fileName: "narasi_bahaya_petir.mp3", format: "mp3", sizeBytes: 412_300, durationSec: 14, uploadedAt: "2026-11-20T02:12:00Z", active: true, src: null },
    { id: "a-test", name: "Narasi uji perangkat", category: "test", fileName: "narasi_pengujian.mp3", format: "mp3", sizeBytes: 228_900, durationSec: 8, uploadedAt: "2026-11-21T07:30:00Z", active: true, src: null },
    { id: "a-close", name: "Alarm penutup standar", category: "closing", fileName: "alarm_penutup.wav", format: "wav", sizeBytes: 96_044, durationSec: 3, uploadedAt: "2026-11-20T02:14:00Z", active: true, src: null },
    { id: "a-ann", name: "Pengumuman kumpul dermaga", category: "announcement", fileName: "pengumuman_dermaga.mp3", format: "mp3", sizeBytes: 301_000, durationSec: 11, uploadedAt: "2026-11-25T09:00:00Z", active: false, src: null },
  ];
}

export function seedPresets(): WarningPreset[] {
  return [
    {
      id: "p-lightning",
      name: "Bahaya petir",
      purpose: "lightning",
      description: "Urutan yang sudah diuji fisik di lapangan.",
      volume: 85,
      fortMode: "whole_sequence",
      steps: [
        { id: "s1", kind: "fort", state: "on" },
        { id: "s2", kind: "audio", audioId: "a-open", durationSec: 3 },
        { id: "s3", kind: "audio", audioId: "a-danger", durationSec: null },
        { id: "s4", kind: "audio", audioId: "a-close", durationSec: 3 },
        { id: "s5", kind: "fort", state: "off" },
      ],
    },
    {
      id: "p-test",
      name: "Pengujian perangkat",
      purpose: "test",
      description: "Untuk uji rutin; volume lebih rendah.",
      volume: 50,
      fortMode: "alarm_only",
      steps: [
        { id: "t1", kind: "fort", state: "on" },
        { id: "t2", kind: "audio", audioId: "a-open", durationSec: 3 },
        { id: "t3", kind: "fort", state: "off" },
        { id: "t4", kind: "audio", audioId: "a-test", durationSec: null },
      ],
    },
    {
      id: "p-announcement",
      name: "Pengumuman manual",
      purpose: "announcement",
      description: "Hanya speaker, tanpa sirine.",
      volume: 70,
      fortMode: "off",
      steps: [{ id: "m1", kind: "audio", audioId: "a-ann", durationSec: null }],
    },
  ];
}

export const SEED_AUTO_SETTINGS: AutoAlertSettings = {
  enabled: false,
  shadowMode: true,
  radiusKm: 10,
  cooldownMin: 15,
  volume: 85,
  presetId: "p-lightning",
};

export const SEED_ACTIVATIONS: ActivationRecord[] = [
  { id: "h1", at: "2026-12-02T09:41:00Z", source: "shadow", mode: "both", presetName: "Bahaya petir", trigger: "AS3935: sambaran 6 km (energi 210 431)", result: "dry_run", detail: "Mode shadow: perangkat tidak diaktifkan.", durationSec: 0 },
  { id: "h2", at: "2026-12-01T03:15:00Z", source: "manual", mode: "both", presetName: "Pengujian perangkat", trigger: "Uji rutin oleh Administrator", result: "success", detail: "FORT dan speaker berjalan normal.", durationSec: 14 },
  { id: "h3", at: "2026-11-30T11:02:00Z", source: "shadow", mode: "both", presetName: "Bahaya petir", trigger: "AS3935: sambaran 14 km", result: "dry_run", detail: "Di luar radius 10 km — tidak memicu.", durationSec: 0 },
  { id: "h4", at: "2026-11-28T08:20:00Z", source: "manual", mode: "speaker", presetName: "Pengumuman manual", trigger: "Pengumuman kumpul dermaga", result: "stopped", detail: "Dihentikan Administrator pada detik ke-6.", durationSec: 6 },
];

export const SEED_DEVICES: DeviceState[] = [
  { id: "relay", name: "Relay GPIO17", detail: "Active-low, mengendalikan kedua FORT", health: "ready" },
  { id: "fort", name: "2× FORT 12V", detail: "Sirine + lampu, satu relay (tidak bisa terpisah)", health: "ready" },
  { id: "speaker", name: "Horn NSH-90", detail: "Melalui amplifier TPA3118", health: "ready" },
  { id: "soundcard", name: "UGREEN USB Sound Card", detail: "Terhubung ke Raspberry Pi 5", health: "ready" },
  { id: "as3935", name: "Sensor petir AS3935", detail: "Pemicu otomatis — tahap validasi", health: "unknown" },
];
