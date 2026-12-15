# Phase 8G — Power Monitoring SEN0291

Status dokumen: staging-only; belum diaktifkan pada production.

## Tujuan dan batasan

Phase 8G menambahkan telemetry SEN0291 sebagai capability additive Contract 2.3.0. Sensor memakai `/dev/i2c-1`, alamat `0x45`, Rshunt `0.01 ohm`, Current LSB `0.001 A`, dan calibration register `4096`.

Kalibrasi saat ini wajib `nominal_unvalidated`: validasi multimeter masih pending. Raspberry Pi masih menggunakan adaptor AC sementara, sehingga telemetry tidak boleh disebut sebagai konsumsi keseluruhan Raspberry Pi.

Tidak ada state-of-charge, persentase baterai, runtime estimate, remaining time, atau visual baterai. `energy_wh` adalah counter akumulasi telemetry.

## Contract 2.3.0

Capability power menambah dua tabel tanpa mengubah wire shape tabel lama:

- `power_samples`: append-only, cursor `edge_id`;
- `power_minute_summary`: mutable summary, cursor `change_seq`.

Server 2.3 menerima envelope 2.2.x dan 2.3.x karena compatibility gate berbasis major version. Edge yang membawa capability 2.3 tidak boleh mengirim tabel power ke server 2.2. Feature flag `POWER_SYNC_ENABLED` default `false` dan hanya boleh menjadi `true` setelah server 2.3 tervalidasi.

Field utama: timestamp/minute UTC, node, cursor, `bus_voltage_v`, `shunt_voltage_mv`, `current_a`, `power_w`, `energy_wh`, `conversion_ready`, `overflow`, `sensor_health`, dan `calibration_status`.

Semantik nilai:

- angka `0` hasil pengukuran valid tetap angka `0`;
- belum ada reading adalah `unavailable`, bukan nol;
- conversion belum siap adalah `not_ready` dengan nilai measurement null;
- overflow adalah `overflow` dengan nilai measurement null;
- reading valid yang melampaui freshness threshold adalah `stale` dan ditandai sebagai last-known, bukan realtime.

## Migration

### PostgreSQL

Alembic `0008_power_monitoring.py` menambah `power_samples`, `power_minute_summary`, unique constraints, foreign keys, dan index. Migration additive dan reversible; tidak menyentuh tabel/cursor lama, data historis, atau `db_epoch`.

### SQLite edge

`edge/migrations/0003_power_tables.sql` menambah kedua tabel power, counter `change_seq`, serta trigger insert/update summary. Migration dipanggil secara idempotent oleh migration runner. Jika tabel summary Phase 8E sudah ada tanpa `change_seq`, runner menambah kolom secara additive dan mengisi sequence deterministik untuk row existing tanpa mengubah nilai telemetry. Cursor sync existing tidak direset dan `db_epoch` tidak diubah.

## Ingestion dan ACK

Satu request tetap berisi satu tabel. Validasi row memakai Pydantic contract. Upsert row, update cursor, dan sync-run metadata berada dalam transaksi database yang sama. Natural key:

- sample: `(node_id, db_epoch, edge_id)`;
- summary: `(node_id, minute_utc, source, device)`; update hanya jika `change_seq` incoming lebih baru.

Edge menyimpan `accepted_cursor` server secara verbatim. Rejected row tidak boleh memblokir stream; strict first sync tetap dapat dipakai saat aktivasi awal.

## Read API

- `GET /api/power/latest?node=`: state dan reading terbaru;
- `GET /api/power/history?from=&to=&interval=&node=`: seri bounded/downsampled;
- `GET /api/power/summary?from=&to=&node=`: min/avg/max dan delta counter energi;
- ekspor data tidak tersedia pada dashboard publik; pemohon diarahkan ke LabKom melalui Contact Us.

API menggunakan auth/read-path dan node resolution existing. Range, interval, dan jumlah point mengikuti bounds query existing. Empty range mengembalikan 200 dengan seri kosong; tidak membuat data sintetis.

Health menambah stream `power`. Node lama/edge 2.2 tanpa telemetry power memperoleh state `no_data`; kondisi ini tidak menurunkan station health.

## Dashboard

Route `/power` mengambil API aktual. Halaman menampilkan:

- sensor availability, freshness/last update, sensor health, calibration;
- voltage, current, power, energy;
- min/average/max dan energy consumed untuk rentang;
- grafik historis, tabel WIB, interval, dan node filter;
- akses export data melalui permintaan resmi ke LabKom/Contact Us;
- disclaimer kalibrasi nominal dan adaptor AC sementara.

## Server-first rollout

1. Review dan rilis Contract/server 2.3.
2. Jalankan Alembic upgrade pada staging terisolasi.
3. Buktikan server 2.3 menerima envelope old edge 2.2 dan tidak mewajibkan power.
4. Jalankan API/security/frontend tests dan staging E2E.
5. Deploy server lebih dahulu; verifikasi weather/lightning tetap normal.
6. Terapkan migration SQLite edge secara additive dengan `POWER_SYNC_ENABLED=false`.
7. Jalankan collector power lokal dan validasi row/status tanpa pengiriman.
8. Verifikasi server version/capability 2.3.
9. Aktifkan power sync paling akhir melalui perubahan eksplisit yang disetujui.
10. Verifikasi ACK/cursor per tabel, rejected=0, dan dashboard memakai data aktual.

## Rollback

### Sebelum aktivasi edge

- biarkan `POWER_SYNC_ENABLED=false`;
- rollback aplikasi server ke release lama bila diperlukan;
- tabel additive boleh dibiarkan dormant agar rollback tidak menghapus data.

### Setelah aktivasi edge

1. Set `POWER_SYNC_ENABLED=false` dan jalankan satu sync cycle untuk membuktikan tabel power tidak terkirim lagi.
2. Jangan reset cursor, jangan ubah `db_epoch`, dan jangan hapus data.
3. Rollback aplikasi/dashboard server bila perlu; pertahankan schema additive.
4. Downgrade Alembic `0008 -> 0007` hanya jika ada persetujuan eksplisit untuk kehilangan tabel power dan setelah backup/verifikasi bahwa data power boleh dibuang. Ini bukan langkah rollback default.
5. Existing weather/lightning sync tetap aktif dan tidak boleh direstart/dimodifikasi di luar scope.

## Handoff Raspberry Pi

Payload konfigurasi (tanpa credential):

```text
CONTRACT_VERSION=2.3.0
NODE_ID=petir2-nelayan-01
POWER_SYNC_ENABLED=false
POWER_SAMPLE_TABLE=power_samples
POWER_SAMPLE_CURSOR=edge_id
POWER_SUMMARY_TABLE=power_minute_summary
POWER_SUMMARY_CURSOR=change_seq
SEN0291_I2C_DEVICE=/dev/i2c-1
SEN0291_I2C_ADDRESS=0x45
SEN0291_RSHUNT_OHM=0.01
SEN0291_CURRENT_LSB_A=0.001
SEN0291_CALIBRATION=4096
CALIBRATION_STATUS=nominal_unvalidated
MULTIMETER_VALIDATION=pending
```

Activation preconditions: server 2.3 live and validated, rollback ready, compatibility 2.2 PASS, migration/schema checks PASS, edge dry-run PASS, no active sync failure latch, and explicit operator approval.
