import type { AudioCategory } from "./types";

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
