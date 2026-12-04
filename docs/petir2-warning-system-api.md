# PETIR 2 — Sistem Peringatan: API dan status integrasi

> **Status dokumen:** implementasi server/panel sudah tidak lagi simulasi untuk status perangkat,
> riwayat, audio, preset, dan pengaturan. Command remote tetap fail-closed sampai commissioning.
> Referensi operasi dan acceptance criteria terbaru: [warning controller commissioning](./petir2-warning-controller-commissioning.md).

Dokumen ini menjelaskan halaman admin **Sistem Peringatan** (`/admin/siren`) di branch
`redesign/petir2-ui-ux`: bagian mana yang sudah memakai API nyata, bagian mana yang masih
simulasi, dan endpoint yang perlu dibangun oleh **Hermes Server Aslab** (FastAPI + PostgreSQL)
dan **Hermes Petir 2** (Raspberry Pi 5 di Desa Nelayan, Sungailiat).

Semua nama endpoint di bagian "Usulan" adalah **rancangan** untuk didiskusikan, bukan kontrak final.
Kontrak final tetap ditulis di `packages/contracts` (aturan contract-first di `AGENTS.md`).

## Hardware yang dimodelkan

| Perangkat | Kontrol | Catatan |
| --- | --- | --- |
| 2× sirine/lampu FORT 12V | Relay active-low GPIO17 | Satu relay untuk kedua unit → tidak bisa dikontrol terpisah |
| Horn speaker NSH-90 | Audio Raspberry Pi → UGREEN USB sound card → amplifier TPA3118 | Dikontrol terpisah dari relay |
| Sensor petir AS3935 | Pemicu peringatan otomatis | Masih tahap validasi |

## Status per fitur di UI

| Fitur | Status | Sumber data |
| --- | --- | --- |
| Status audit backend (perintah uji terakhir) | Terintegrasi, baca saja | `GET /api/siren/audit-test/latest` |
| Riwayat uji audit backend | Terintegrasi, baca saja | `GET /api/siren/audit-test/history`, `GET /api/siren/audit-test/options` |
| Kirim uji audit backend | Terintegrasi, **dikunci saat development** | `POST /api/siren/audit-test` (tombol nonaktif bila `NODE_ENV !== "production"`) |
| Kontrol manual (sirine / speaker / keduanya, durasi, volume, mulai/hentikan) | Simulasi | State lokal di browser |
| Status perangkat realtime (relay, FORT, speaker, sound card, AS3935) | Simulasi | `SEED_DEVICES` + status simulasi |
| Buat suara dengan AI (ElevenLabs) | Terintegrasi, memakai kredit ElevenLabs | `POST /internal/tts` (route Next.js, admin saja) → ElevenLabs `text-to-speech` |
| Pustaka audio (unggah, ganti, ganti nama, preview, aktif, hapus) | Simulasi | Memori browser; preview memakai `<audio>` di browser |
| Urutan & preset (bahaya petir, pengujian, pengumuman manual) | Simulasi | `seedPresets()` |
| Pengaturan peringatan otomatis (radius, cooldown, volume, preset, shadow) | Simulasi; tombol aktif **dikunci** | `SEED_AUTO_SETTINGS` |
| Riwayat aktivasi (manual/otomatis/shadow, pemicu, hasil) | Simulasi | `SEED_ACTIVATIONS` + hasil simulasi |

Setiap panel di UI memakai badge **"Terintegrasi · baca saja"** atau **"Simulasi · data mock"**.
Data simulasi hilang saat halaman dimuat ulang.

Kode terkait: `web/src/app/admin/siren/page.tsx`, `web/src/components/warning/*`,
`web/src/lib/warning/*`.

## Suara AI (ElevenLabs)

Route server Next.js `web/src/app/internal/tts/route.ts`:

- `GET /internal/tts` → `{ configured, customVoice }`.
- `POST /internal/tts` `{ text (≤1000 karakter, boleh berisi audio tag seperti `[urgent]`), delivery: expressive|natural|steady }` → `audio/mpeg`.
- Model `eleven_v4` (mendukung audio tag dan bahasa Indonesia; hanya Stability + Similarity, tanpa Speed/Style/SSML break). `delivery` dipetakan ke stability 0.3/0.5/0.8; suara dari `ELEVENLABS_VOICE_ID` (default suara perempuan bawaan).
- Key `ELEVENLABS_API_KEY` hanya ada di environment server web, tidak pernah dikirim ke browser.
- Di luar mode development, route hanya melayani permintaan dengan `X-API-Key` yang diterima
  `GET /api/system/summary` backend, supaya kredit tidak bisa dipakai pengunjung publik.
- Hasil disimpan ke pustaka audio (masih simulasi di browser). Setelah endpoint
  `POST /api/warning/audio` tersedia, file MP3 ini diunggah ke sana.

## Endpoint yang sudah ada (server)

Semua di bawah `/api/siren`, memerlukan `SIREN_AUDIT_ENABLED` dan principal admin
(`verify_admin_user`: `X-API-Key` atau Cloudflare Access).

| Metode | Path | Dipakai UI |
| --- | --- | --- |
| GET | `/audit-test/options` | Ya (form uji audit) |
| GET | `/audit-test/latest?node=` | Ya |
| GET | `/audit-test/history?node=&status=&from=&to=&page=&page_size=` | Ya |
| POST | `/audit-test` | Ya, hanya di build production |
| GET | `/commands/pending` (node token) | Tidak (dipakai edge) |
| POST | `/audit-test/status` (node token) | Tidak (callback edge) |

Saat ini produksi memakai `ADMIN_AUTH_MODE=disabled` tanpa key, sehingga endpoint admin menjawab
`503 ACCESS_CONTROL_NOT_CONFIGURED`. UI menampilkannya sebagai error, bukan data kosong.

## Usulan endpoint — Hermes Server Aslab

Prinsip yang dipertahankan: **PUSH only** (server tidak memanggil Pi), perintah masuk antrean,
edge mengambil lewat `commands/pending`, lalu melapor status lewat callback. Jalur tulis tetap
terpisah dari jalur baca.

### Kontrol manual

| Metode | Path | Isi |
| --- | --- | --- |
| POST | `/api/warning/activations` | `{ nodeId, mode: "siren"\|"speaker"\|"both", sirenDurationSec?, audioId?, presetId?, volume, reason }` → antrekan perintah, kembalikan `activationId` |
| POST | `/api/warning/activations/{id}/stop` | Minta penghentian segera |
| GET | `/api/warning/activations/{id}` | Status + linimasa status dari edge |
| GET | `/api/warning/activations?node=&source=&result=&from=&to=&page=` | Riwayat (manual, otomatis, shadow) dengan `trigger` dan `result` |

Server wajib memvalidasi batas: durasi sirine 1–60 dtk, volume 0–100, cooldown per node,
dan menolak aktivasi saat node offline.

### Status perangkat

| Metode | Path | Isi |
| --- | --- | --- |
| GET | `/api/warning/devices?node=` | `{ relay, fort, speaker, soundcard, as3935 }` masing-masing `{ health: ready\|active\|fault\|unknown, detail, updatedAt }` |
| POST | `/api/warning/devices/heartbeat` | Mesin edge saja: bearer token node + payload lima perangkat; server menyimpan waktu terima sendiri. Tidak terlihat di OpenAPI. |

Heartbeat berlaku selama 120 detik (dapat dikonfigurasi), dengan batas **inklusif**: pada usia tepat 120 detik status sudah `unknown`. `updatedAt` terakhir dipertahankan untuk diagnosis. Endpoint heartbeat tersedia saat command peringatan tetap terkunci.

### Pustaka audio

| Metode | Path | Isi |
| --- | --- | --- |
| GET | `/api/warning/audio` | Daftar `{ id, name, category, fileName, format, sizeBytes, durationSec, uploadedAt, active, sha256 }` |
| POST | `/api/warning/audio` (multipart) | Unggah; validasi server: WAV/MP3 via magic bytes, ≤10 MB, ≤180 dtk |
| PUT | `/api/warning/audio/{id}/file` (multipart) | Ganti file |
| PATCH | `/api/warning/audio/{id}` | `{ name?, active? }`; satu `active` per kategori |
| DELETE | `/api/warning/audio/{id}` | Tolak jika dipakai preset aktif |
| GET | `/api/warning/audio/{id}/stream` | Untuk preview di browser (admin saja) |

Kategori: `opening`, `danger`, `test`, `closing`, `announcement`.

### Preset & urutan

| Metode | Path | Isi |
| --- | --- | --- |
| GET | `/api/warning/presets` | Daftar preset |
| PUT | `/api/warning/presets/{id}` | `{ name, volume, fortMode: whole_sequence\|alarm_only\|off, steps[] }` |

`steps[]`: `{ kind: "fort", state: "on"|"off" }`, `{ kind: "audio", audioId, durationSec|null }`
(`null` = sampai selesai), `{ kind: "pause", durationSec }`.

### Peringatan otomatis

| Metode | Path | Isi |
| --- | --- | --- |
| GET | `/api/warning/auto-settings?node=` | `{ enabled, shadowMode, radiusKm, cooldownMin, volume, presetId, validationStatus }` |
| PUT | `/api/warning/auto-settings?node=` | Sama; server **menolak `enabled=true`** sampai `validationStatus = "validated"` |

## Usulan — Hermes Petir 2 (Raspberry Pi 5)

Semua tambahan bersifat **aditif**: proses ingest dan layanan yang sudah berjalan tidak diubah.

1. **Executor perintah** memakai antrean yang sudah ada (`/api/siren/commands/pending` dan
   `/audit-test/status`), dengan tipe perintah baru `warning_activation` dan `warning_stop`.
2. **Relay GPIO17 active-low**: logika LOW = FORT menyala. Watchdog wajib memaksa HIGH (mati)
   saat proses berhenti, timeout, atau perintah stop.
3. **Audio**: putar file lokal lewat ALSA ke perangkat UGREEN, volume diatur per aktivasi.
   File disinkronkan dari server (unduh per `sha256`), tidak di-stream langsung.
4. **Laporan status**: `queued → acknowledged → executing → success|failed|stopped`, dengan langkah
   urutan yang sedang berjalan, untuk mengisi linimasa di UI.
5. **Heartbeat perangkat** untuk `/api/warning/devices`: status relay, keberadaan sound card,
   dan kondisi AS3935. Reporter awal adalah read-only: hanya memeriksa systemd collector,
   `/proc/asound/cards`, serta keberadaan GPIO; relay/FORT/speaker tetap `unknown` tanpa uji fisik.
6. **Mode shadow**: evaluasi pemicu AS3935 (radius, cooldown) lalu **catat saja** sebagai aktivasi
   `source=shadow, result=dry_run` tanpa menyentuh GPIO atau audio.

## Batas keselamatan selama development

- Build lokal (`npm run dev`) tidak pernah mengirim perintah perangkat; `POST /api/siren/audit-test`
  dikunci di UI saat development.
- Peringatan otomatis tidak bisa diaktifkan dari UI sampai validasi AS3935 selesai dan disetujui.
- Firmware, ingest, dan layanan Pi tidak diubah oleh pekerjaan frontend ini.
