# PETIR 2.0 Warning Controller — commissioning dan batas operasi

## Tujuan

Server PETIR 2.0 menyediakan panel admin untuk monitoring perangkat, pustaka/preset audio,
riwayat aktivasi, dan command remote berbasis antrean. Server **tidak** membuka koneksi masuk
ke Raspberry Pi; Pi kelak mengambil command sendiri (pull) dan mengirim callback status.

## Batas keselamatan yang wajib dipertahankan

- `WARNING_COMMANDS_ENABLED=false` adalah default produksi dan harus tetap false sampai
  commissioning tertulis selesai.
- `EDGE_WARNING_ACTUATION_ENABLED=false` adalah default edge dan tidak boleh diubah hanya
  karena server/dashboard tersedia.
- Heartbeat status bersifat observasional/read-only. Ia tidak melakukan GPIO write, relay/FORT
  switching, playback audio, atau test horn/speaker.
- Automatic warning lokal Raspberry Pi merupakan kontrol mandiri: keputusan sensor, watchdog,
  timeout, dan fail-safe lokal harus dapat bekerja ketika server/DNS/Internet/Tailscale tidak
  tersedia. Kegagalan server tidak boleh menunda, mengaktifkan, atau mematikan automatic warning
  lokal.
- Remote command hanyalah jalur tambahan yang diproses oleh executor Pi setelah commissioning.

## Lifecycle command remote

1. Admin terautentikasi membuat activation dengan `idempotencyKey`.
2. Server menyimpan command ber-TTL, cooldown per node, riwayat awal `queued`, dan tidak
   menghubungi Pi.
3. Pi mengambil command melalui endpoint node-token. Claim memakai lease token dan masa lease.
4. Pi mengirim callback dengan `callbackEventId` unik dan lease token.
5. Server menerima transisi legal saja dan menyimpan timeline. Callback retry dengan event ID sama
   bersifat idempoten.
6. Command yang tidak diambil sebelum expiry menjadi `failed`; command itu tidak boleh aktif lagi
   pada perubahan gate berikutnya.

## Readiness sebelum command dapat diantrikan

Server menolak activation kecuali:

- node aktif dan telemetry node tidak offline;
- heartbeat lima perangkat (`relay`, `fort`, `speaker`, `soundcard`, `as3935`) fresh dan semuanya
  `ready`;
- audio yang dipilih aktif; preset yang dipilih aktif;
- cooldown tidak aktif; dan
- gate command di server sedang diizinkan.

Dengan heartbeat saat ini, relay/FORT/speaker adalah `unknown`; karena itu activation tetap akan
tertolak bahkan bila gate server tidak sengaja berubah.

## Urutan commissioning fisik (memerlukan persetujuan eksplisit setiap tahap)

1. Review source, migration disposable, contract, concurrency, dan fail-closed regression.
2. Inspeksi pasif wiring/power/GPIO tanpa write atau playback.
3. Dry-run logical: command gate server tetap false dan executor hanya memvalidasi format/payload.
4. Commission relay tanpa beban, satu command berdurasi pendek dengan observer dan rollback.
5. Commission FORT/lampu satu kali, terisolasi dan terukur.
6. Commission soundcard/amplifier tanpa horn publik.
7. Commission horn/speaker terakhir dengan pemberitahuan lingkungan.
8. Uji satu preset terpadu, satu command pada satu waktu.
9. Evaluasi automatic warning lokal secara terpisah dalam kondisi server putus; watchdog lokal
   dan kebijakan trigger lokal harus tetap bekerja mandiri.

## Rollback

- Tutup command server: `WARNING_COMMANDS_ENABLED=false`, lalu targeted recreate service backend
  hanya setelah persetujuan perubahan produksi.
- Tutup aktuasi edge: `EDGE_WARNING_ACTUATION_ENABLED=false`, lalu nonaktifkan executor khusus
  tanpa menyentuh collector atau `petir2-sync.timer`.
- Jangan memakai endpoint pending/callback/activation untuk health check.
- Heartbeat read-only boleh tetap berjalan dan perangkat akan kembali `unknown` setelah stale
  timeout jika timer dihentikan.
