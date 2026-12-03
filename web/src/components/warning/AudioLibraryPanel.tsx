"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { Icon } from "@/components/common/Icon";
import { fetchWarningAudioBlob } from "@/lib/api";
import { AUDIO_CATEGORY_LABEL, AUDIO_LIMITS } from "@/lib/warning/config";
import type { AudioAsset, AudioCategory } from "@/lib/warning/types";
import { ConfirmDialog, Field, IntegrationBadge, Panel, btnGhost, btnPrimary, btnSmall, formatBytes, formatSec, formatWib, inputCls } from "./ui";
import { useWarningStore } from "./WarningStore";

const CATEGORIES = Object.keys(AUDIO_CATEGORY_LABEL) as AudioCategory[];

function readDuration(url: string): Promise<number | null> {
  return new Promise((resolve) => {
    const audio = new Audio();
    audio.preload = "metadata";
    audio.onloadedmetadata = () => resolve(Number.isFinite(audio.duration) ? audio.duration : null);
    audio.onerror = () => resolve(null);
    audio.src = url;
  });
}

async function validateFile(file: File): Promise<{ ok: true } | { ok: false; error: string }> {
  const ext = file.name.split(".").pop()?.toLowerCase();
  if (ext !== "wav" && ext !== "mp3") return { ok: false, error: "Format harus WAV atau MP3." };
  if (file.type && !AUDIO_LIMITS.mimeTypes.includes(file.type)) return { ok: false, error: `Tipe file ${file.type} tidak dikenali sebagai WAV/MP3.` };
  if (file.size > AUDIO_LIMITS.maxBytes) return { ok: false, error: `Ukuran maksimal ${formatBytes(AUDIO_LIMITS.maxBytes)}.` };
  const url = URL.createObjectURL(file);
  const duration = await readDuration(url);
  URL.revokeObjectURL(url);
  if (duration == null) return { ok: false, error: "File tidak dapat dibaca sebagai audio." };
  if (duration > AUDIO_LIMITS.maxDurationSec) return { ok: false, error: `Durasi maksimal ${AUDIO_LIMITS.maxDurationSec} detik.` };
  return { ok: true };
}

function UploadForm() {
  const { uploadAudio } = useWarningStore();
  const fileRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState("");
  const [category, setCategory] = useState<AudioCategory>("announcement");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    const file = fileRef.current?.files?.[0];
    if (!file) return setError("Pilih file audio terlebih dahulu.");
    setBusy(true);
    try {
      const result = await validateFile(file);
      if (!result.ok) return setError(result.error);
      await uploadAudio(name.trim() || file.name.replace(/\.(wav|mp3)$/i, ""), category, file);
      setError(null);
      setName("");
      setPicked(null);
      if (fileRef.current) fileRef.current.value = "";
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Gagal mengunggah audio.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="grid gap-4 rounded-xl border border-dashed border-[var(--color-border)] p-4 md:grid-cols-[1.3fr_1fr_1fr_auto] md:items-end">
      <Field label="File audio" htmlFor="audio-file" hint={`WAV/MP3, maks ${formatBytes(AUDIO_LIMITS.maxBytes)}, ${AUDIO_LIMITS.maxDurationSec} dtk`}>
        <label htmlFor="audio-file" className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)] px-2 text-sm">
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-sea/15 px-3 py-1.5 font-semibold text-sea"><Icon name="arrow" className="h-4 w-4 -rotate-90" />Pilih file</span>
          <span className="truncate text-[var(--color-text-muted)]">{picked ?? "Belum ada file dipilih"}</span>
          <input ref={fileRef} id="audio-file" type="file" accept=".wav,.mp3,audio/wav,audio/mpeg" className="sr-only" onChange={(event) => { setPicked(event.target.files?.[0]?.name ?? null); setError(null); }} />
        </label>
      </Field>
      <Field label="Nama" htmlFor="audio-name"><input id="audio-name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Opsional" className={inputCls} /></Field>
      <Field label="Kategori" htmlFor="audio-cat"><select id="audio-cat" value={category} onChange={(event) => setCategory(event.target.value as AudioCategory)} className={inputCls}>{CATEGORIES.map((item) => <option key={item} value={item}>{AUDIO_CATEGORY_LABEL[item]}</option>)}</select></Field>
      <button type="submit" disabled={busy} className={btnPrimary}>{busy ? "Mengunggah…" : "Unggah"}</button>
      {error ? <p role="alert" className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-300 md:col-span-4">{error}</p> : null}
    </form>
  );
}

function AudioRow({ audio }: { audio: AudioAsset }) {
  const { replaceAudio, renameAudio, removeAudio, setActiveAudio } = useWarningStore();
  const replaceRef = useRef<HTMLInputElement>(null);
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(audio.name);
  const [error, setError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try { await action(); } catch (cause) { setError(cause instanceof Error ? cause.message : "Operasi gagal."); } finally { setBusy(false); }
  };

  const loadPreview = () => run(async () => {
    const blob = await fetchWarningAudioBlob(audio.id);
    if (preview) URL.revokeObjectURL(preview);
    setPreview(URL.createObjectURL(blob));
  });

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-[var(--color-border)] bg-[var(--color-bg)]/50 p-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          {editing ? (
            <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); void run(async () => { await renameAudio(audio.id, draftName.trim() || audio.name); setEditing(false); }); }}>
              <input aria-label="Nama audio" value={draftName} onChange={(event) => setDraftName(event.target.value)} className={inputCls} autoFocus />
              <button type="submit" disabled={busy} className={btnGhost}>Simpan</button>
            </form>
          ) : <p className="flex flex-wrap items-center gap-2 font-semibold text-[var(--color-text)]">{audio.name}{audio.active ? <span className="rounded-full bg-emerald-400/15 px-2 py-0.5 text-[11px] font-semibold text-emerald-300">Aktif</span> : null}</p>}
          <p className="mt-1 truncate text-xs text-[var(--color-text-muted)]">{audio.fileName} · {audio.format.toUpperCase()} · {formatBytes(audio.sizeBytes)} · {formatSec(audio.durationSec)} · {formatWib(audio.uploadedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {!audio.active ? <button type="button" disabled={busy} className={btnSmall} onClick={() => void run(() => setActiveAudio(audio.id))}>Jadikan aktif</button> : null}
          <button type="button" disabled={busy} className={btnSmall} onClick={() => { setDraftName(audio.name); setEditing((value) => !value); }}>Ganti nama</button>
          <button type="button" disabled={busy} className={btnSmall} onClick={() => replaceRef.current?.click()}>Ganti file</button>
          <button type="button" disabled={busy} className={btnSmall} onClick={() => void loadPreview()}>Muat preview</button>
          <button type="button" disabled={busy} aria-label={`Hapus ${audio.name}`} className={`${btnSmall} hover:text-red-300`} onClick={() => setConfirmDelete(true)}>Hapus</button>
          <input ref={replaceRef} type="file" accept=".wav,.mp3,audio/wav,audio/mpeg" className="hidden" onChange={(event) => { const file = event.target.files?.[0]; if (file) void run(async () => { const valid = await validateFile(file); if (!valid.ok) throw new Error(valid.error); await replaceAudio(audio.id, file); }); }} />
        </div>
      </div>
      {preview ? <audio controls preload="none" src={preview} className="h-10 w-full [color-scheme:dark]" aria-label={`Preview ${audio.name}`} /> : <p className="rounded-lg bg-white/5 px-3 py-2 text-xs text-[var(--color-text-muted)]">Preview diambil aman dari backend setelah tombol “Muat preview” ditekan.</p>}
      {error ? <p role="alert" className="text-sm text-red-300">{error}</p> : null}
      <ConfirmDialog open={confirmDelete} title="Hapus audio?" confirmLabel="Hapus" danger onCancel={() => setConfirmDelete(false)} onConfirm={() => { setConfirmDelete(false); void run(() => removeAudio(audio.id)); }}><p>&ldquo;{audio.name}&rdquo; akan dihapus jika tidak dipakai preset.</p></ConfirmDialog>
    </li>
  );
}

export function AudioLibraryPanel() {
  const { audios, isLoading, error, refresh } = useWarningStore();
  return (
    <Panel title="Pustaka audio" description="Tersimpan persisten di backend; preview hanya diputar di browser." badge={<IntegrationBadge kind="live" />}>
      {error ? <div className="mb-4 rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-300">Data audio gagal dimuat. <button type="button" className="underline" onClick={() => void refresh()}>Coba lagi</button></div> : null}
      <div className="flex flex-col gap-6">
        <UploadForm />
        {isLoading ? <div className="h-24 animate-pulse rounded-xl bg-[var(--color-border)]" /> : CATEGORIES.map((category) => {
          const items = audios.filter((audio) => audio.category === category);
          return <div key={category}><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold text-[var(--color-text-muted)]"><Icon name="wave" className="h-4 w-4" />{AUDIO_CATEGORY_LABEL[category]} <span className="text-xs font-normal">({items.length})</span></h3>{items.length ? <ul className="flex flex-col gap-2">{items.map((audio) => <AudioRow key={audio.id} audio={audio} />)}</ul> : <p className="rounded-xl border border-[var(--color-border)] px-4 py-3 text-sm text-[var(--color-text-muted)]">Belum ada audio di kategori ini.</p>}</div>;
        })}
      </div>
    </Panel>
  );
}
