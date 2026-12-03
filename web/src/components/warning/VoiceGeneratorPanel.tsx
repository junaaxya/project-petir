"use client";

import { useEffect, useRef, useState } from "react";
import { Icon } from "@/components/common/Icon";
import { getAdminKey } from "@/lib/adminAuth";
import { AUDIO_CATEGORY_LABEL } from "@/lib/warning/mockData";
import type { AudioCategory } from "@/lib/warning/types";
import { autoTag, stripTags } from "@/lib/warning/autoTag";
import { Field, Panel, btnGhost, btnPrimary, formatBytes, inputCls } from "./ui";
import { useWarningStore } from "./WarningStore";

const MAX_TEXT = 1000;

const TAGS: { tag: string; label: string }[] = [
  { tag: "[calm]", label: "Tenang" },
  { tag: "[clear voice]", label: "Jelas" },
  { tag: "[warm, friendly]", label: "Ramah" },
  { tag: "[gentle, caring]", label: "Peduli" },
  { tag: "[serious]", label: "Serius" },
  { tag: "[short pause]", label: "Jeda" },
];

const VOICES: { value: string; label: string; hint: string }[] = [
  { value: "sarah", label: "Sarah", hint: "Dewasa, menenangkan, percaya diri" },
  { value: "matilda", label: "Matilda", hint: "Profesional, berwibawa" },
  { value: "alice", label: "Alice", hint: "Jelas, seperti pengajar" },
  { value: "bella", label: "Bella", hint: "Cerah, hangat" },
];

const DELIVERY: { value: "expressive" | "natural" | "steady"; label: string; hint: string }[] = [
  { value: "expressive", label: "Ekspresif", hint: "Intonasi paling hidup, hasil lebih bervariasi" },
  { value: "natural", label: "Natural", hint: "Seimbang, cocok untuk kebanyakan narasi" },
  { value: "steady", label: "Stabil", hint: "Datar dan konsisten setiap kali dibuat" },
];

const TEMPLATES: { label: string; category: AudioCategory; name: string; text: string }[] = [
  {
    label: "Waspada ±15 menit",
    category: "danger",
    name: "Imbauan waspada petir (AI)",
    text: "Perhatian, warga dan nelayan Desa Nelayan, Sungailiat. Sistem pendeteksi petir memperkirakan ada potensi petir di sekitar wilayah kita dalam lima belas menit ke depan.\nDiimbau untuk tetap tenang dan meningkatkan kewaspadaan. Bagi yang sedang berada di laut atau di pantai, sebaiknya mulai bersiap mencari tempat berteduh yang aman. Hindari berdiri di area terbuka, dan menjauhlah dari tiang atau pohon yang tinggi.\nTerima kasih.",
  },
  {
    label: "Petir mendekat",
    category: "danger",
    name: "Imbauan petir mendekat (AI)",
    text: "Perhatian, warga dan nelayan Desa Nelayan, Sungailiat. Aktivitas petir terdeteksi semakin dekat dengan wilayah kita.\nDiimbau untuk berteduh sementara di bangunan atau tempat yang aman, dan menjauh dari air serta area terbuka. Tetap tenang, dan ikuti informasi berikutnya.\nTerima kasih.",
  },
  {
    label: "Pengujian",
    category: "test",
    name: "Narasi pengujian (AI)",
    text: "Ini adalah pengujian sistem peringatan dini petir Desa Nelayan, Sungailiat. Sekali lagi, ini hanya pengujian. Tidak ada bahaya, silakan lanjutkan aktivitas seperti biasa.\nTerima kasih.",
  },
  {
    label: "Kondisi aman",
    category: "closing",
    name: "Informasi kondisi aman (AI)",
    text: "Informasi untuk warga dan nelayan Desa Nelayan, Sungailiat. Potensi petir di sekitar wilayah kita sudah berkurang. Aktivitas dapat dilanjutkan seperti biasa, dengan tetap memperhatikan kondisi cuaca.\nTerima kasih.",
  },
];

type Status = { configured: boolean; customVoice: boolean } | "error" | null;

const ERROR_TEXT: Record<string, string> = {
  UNAUTHORIZED: "Sesi admin tidak valid. Masuk ulang lalu coba lagi.",
  TTS_NOT_CONFIGURED: "API key ElevenLabs belum dipasang di server dashboard.",
  TEXT_REQUIRED: "Teks narasi masih kosong.",
  TEXT_TOO_LONG: `Teks maksimal ${MAX_TEXT} karakter.`,
};

const UPSTREAM_TEXT: Record<string, string> = {
  detected_unusual_activity: "ElevenLabs menonaktifkan akses Free Tier akun ini karena aktivitas tidak biasa. Perlu langganan berbayar atau akun lain.",
  quota_exceeded: "Kuota karakter ElevenLabs bulan ini sudah habis.",
  voice_not_found: "Suara yang dipilih tidak ditemukan di akun ElevenLabs.",
  invalid_api_key: "API key ElevenLabs tidak valid.",
  missing_permissions: "API key ElevenLabs tidak punya izin Text to Speech.",
};

function readDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => resolve(null);
    audio.src = url;
  });
}

function authHeaders(): Record<string, string> {
  const key = getAdminKey();
  return key ? { "X-API-Key": key } : {};
}

export function VoiceGeneratorPanel() {
  const { upsertAudio } = useWarningStore();
  const [status, setStatus] = useState<Status>(null);
  const [text, setText] = useState(() => autoTag(TEMPLATES[0].text));
  const [name, setName] = useState(TEMPLATES[0].name);
  const [category, setCategory] = useState<AudioCategory>(TEMPLATES[0].category);
  const [delivery, setDelivery] = useState<(typeof DELIVERY)[number]["value"]>("natural");
  const [voice, setVoice] = useState("sarah");
  const textRef = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<{ url: string; size: number } | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let alive = true;
    fetch("/internal/tts", { headers: authHeaders(), cache: "no-store" })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then((data: { configured: boolean; customVoice: boolean }) => alive && setStatus(data))
      .catch(() => alive && setStatus("error"));
    return () => {
      alive = false;
    };
  }, []);

  const applyTemplate = (index: number) => {
    const t = TEMPLATES[index];
    setText(autoTag(t.text));
    setName(t.name);
    setCategory(t.category);
    setError(null);
  };

  const generate = async () => {
    setBusy(true);
    setError(null);
    setSaved(false);
    try {
      const res = await fetch("/internal/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json", ...authHeaders() },
        body: JSON.stringify({ text, delivery, voice }),
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => ({}))) as { error?: string; upstreamStatus?: number; upstreamCode?: string | null };
        const known = (data.upstreamCode ? UPSTREAM_TEXT[data.upstreamCode] : undefined) ?? (data.error ? ERROR_TEXT[data.error] : undefined);
        setError(known ?? (data.upstreamStatus === 401 ? "API key ElevenLabs ditolak. Periksa key di server." : data.upstreamStatus === 429 ? "Kuota ElevenLabs habis atau terlalu banyak permintaan. Coba lagi nanti." : "Gagal membuat suara. Coba lagi."));
        return;
      }
      const blob = await res.blob();
      if (result) URL.revokeObjectURL(result.url);
      setResult({ url: URL.createObjectURL(blob), size: blob.size });
    } catch {
      setError("Tidak dapat terhubung ke server dashboard.");
    } finally {
      setBusy(false);
    }
  };

  const insertTag = (tag: string) => {
    const el = textRef.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const before = text.slice(0, start);
    const insert = `${before && !before.endsWith(" ") ? " " : ""}${tag} `;
    const next = (before + insert + text.slice(end)).slice(0, MAX_TEXT);
    setText(next);
    requestAnimationFrame(() => {
      el?.focus();
      const pos = Math.min(start + insert.length, next.length);
      el?.setSelectionRange(pos, pos);
    });
  };

  const save = async () => {
    if (!result) return;
    const durationSec = await readDuration(result.url);
    const slug = (name.trim() || "narasi-ai").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    upsertAudio({
      id: `ai-${Date.now()}`,
      name: name.trim() || "Narasi AI",
      category,
      fileName: `${slug}.mp3`,
      format: "mp3",
      sizeBytes: result.size,
      durationSec,
      uploadedAt: new Date().toISOString(),
      active: false,
      src: result.url,
    });
    setResult(null);
    setSaved(true);
  };

  const ready = status !== null && status !== "error" && status.configured;

  return (
    <Panel
      title="Buat suara dengan AI"
      description="Tulis narasi, lalu buat suara perempuan khusus peringatan lewat ElevenLabs v4. Hasilnya bisa didengar dulu sebelum disimpan ke pustaka."
      badge={<span className="inline-flex shrink-0 items-center rounded-full border border-emerald-400/40 bg-emerald-400/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-300">ElevenLabs v4 · memakai kredit</span>}
    >
      {status === null ? <div className="mb-4 h-10 animate-pulse rounded-xl bg-[var(--color-border)]" /> : null}
      {status === "error" ? <p className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">Status layanan suara tidak dapat diperiksa.</p> : null}
      {status !== null && status !== "error" && !status.configured ? (
        <p className="mb-4 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-sm text-amber-200">API key ElevenLabs belum dipasang di server dashboard (variabel <code>ELEVENLABS_API_KEY</code>).</p>
      ) : null}

      <div className="flex flex-col gap-4">
        <div>
        <p className="mb-2 text-sm font-medium text-[var(--color-text)]">Templat narasi</p>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label="Templat narasi">
          {TEMPLATES.map((t, i) => (
            <button key={t.label} type="button" onClick={() => applyTemplate(i)} className="min-h-11 rounded-xl border border-[var(--color-border)] px-2 text-xs font-medium text-[var(--color-text-muted)] transition hover:border-sea/60 hover:text-[var(--color-text)] sm:text-sm">
              {t.label}
            </button>
          ))}
        </div>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium text-[var(--color-text)]">Tag intonasi</p>
          <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap" role="group" aria-label="Sisipkan tag intonasi">
            {TAGS.map((t) => (
              <button key={t.tag} type="button" onClick={() => insertTag(t.tag)} title={`Sisipkan ${t.tag}`} className="min-h-10 rounded-xl border border-sea/30 bg-sea/5 px-2 text-xs font-medium text-sea transition hover:bg-sea/15 sm:px-3">
                {t.label}
              </button>
            ))}
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:flex">
            <button type="button" onClick={() => setText((t) => autoTag(t))} className={`${btnPrimary} sm:w-auto`}><Icon name="bolt" className="h-4 w-4" />Tag otomatis</button>
            <button type="button" onClick={() => setText((t) => stripTags(t))} className={btnGhost}>Hapus semua tag</button>
          </div>
          <p className="mt-2 text-xs leading-5 text-[var(--color-text-muted)]">Tag otomatis membaca isi tiap kalimat (informasi, imbauan, pengujian, penutup) lalu memberi nada yang sesuai. Tag dalam kurung siku mengatur cara bicara kalimat sesudahnya dan tidak ikut dibacakan. Titik tiga (…) memberi jeda, huruf kapital memberi penekanan.</p>
        </div>

        <Field label="Teks narasi" htmlFor="tts-text" hint={`${text.length}/${MAX_TEXT} karakter`}>
          <textarea ref={textRef} id="tts-text" value={text} maxLength={MAX_TEXT} rows={6} onChange={(e) => setText(e.target.value)} className={`${inputCls} min-h-32 py-3 leading-6`} />
        </Field>

        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Nama audio" htmlFor="tts-name">
            <input id="tts-name" value={name} onChange={(e) => setName(e.target.value)} className={inputCls} />
          </Field>
          <Field label="Kategori" htmlFor="tts-cat">
            <select id="tts-cat" value={category} onChange={(e) => setCategory(e.target.value as AudioCategory)} className={inputCls}>
              {(Object.keys(AUDIO_CATEGORY_LABEL) as AudioCategory[]).map((c) => <option key={c} value={c}>{AUDIO_CATEGORY_LABEL[c]}</option>)}
            </select>
          </Field>
        </div>

        <Field label="Suara" htmlFor="tts-voice" hint={VOICES.find((v) => v.value === voice)?.hint}>
          <select id="tts-voice" value={voice} onChange={(e) => setVoice(e.target.value)} className={inputCls}>
            {VOICES.map((v) => <option key={v.value} value={v.value}>{v.label} · perempuan</option>)}
          </select>
        </Field>

        <div>
          <p className="mb-2 text-sm font-medium text-[var(--color-text)]">Gaya penyampaian</p>
          <div className="grid grid-cols-3 gap-1 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] p-1" role="group" aria-label="Gaya penyampaian">
            {DELIVERY.map((d) => (
              <button key={d.value} type="button" aria-pressed={delivery === d.value} onClick={() => setDelivery(d.value)} className={`min-h-10 rounded-lg text-sm font-medium transition ${delivery === d.value ? "bg-accent font-semibold text-slate-950" : "text-[var(--color-text-muted)] hover:text-[var(--color-text)]"}`}>
                {d.label}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-[var(--color-text-muted)]">{DELIVERY.find((d) => d.value === delivery)?.hint}</p>
        </div>

        <button type="button" onClick={() => void generate()} disabled={!ready || busy || !text.trim()} className={`${btnPrimary} w-full sm:w-auto sm:self-start`}>
          <Icon name="wave" className="h-4 w-4" />
          {busy ? "Membuat suara…" : "Buat suara"}
        </button>

        {error ? <p role="alert" className="rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300">{error}</p> : null}
        {saved ? <p className="rounded-xl border border-emerald-400/30 bg-emerald-400/10 px-3 py-2 text-sm text-emerald-200">Tersimpan ke pustaka di kategori {AUDIO_CATEGORY_LABEL[category]}.</p> : null}

        {result ? (
          <div className="flex flex-col gap-3 rounded-xl border border-sea/30 bg-sea/5 p-4">
            <p className="text-sm font-semibold text-[var(--color-text)]">Hasil · MP3 · {formatBytes(result.size)}</p>
            <audio controls src={result.url} className="h-10 w-full [color-scheme:dark]" aria-label="Preview suara AI" />
            <div className="grid grid-cols-2 gap-2 sm:flex">
              <button type="button" onClick={() => void save()} className={btnPrimary}>Simpan ke pustaka</button>
              <a href={result.url} download={`${name.trim() || "narasi-ai"}.mp3`} className={`${btnGhost} text-center`}>Unduh MP3</a>
            </div>
          </div>
        ) : null}
      </div>
    </Panel>
  );
}
