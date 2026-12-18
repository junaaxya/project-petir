# Edge Deployment — Raspberry Pi

How to roll out the PetirDashboard sync worker on the **live** Raspberry Pi. The rollout is **additive**: it adds a single-run sync job on a systemd timer and never replaces, restarts, or modifies the running `weather-ingest` / `lightning-ingest` services.

> Build and test happen on the laptop. These steps run on the Pi only at deploy time. Test the migration on a **copy** of the DB first (see [edge-migration.md](./edge-migration.md)).

## Prerequisites

- Pi reachable over the network to the lab server (`SERVER_URL`).
- The node is registered in the server's `edge_nodes` table with a token hash; you hold the matching `NODE_TOKEN`.
- Python 3.11+ on the Pi. `uv` is preferred but optional (the bootstrap falls back to `venv` + `pip`).
- The repo (or at least `edge/`, `packages/contracts/`, `scripts/`) available on the Pi.

## What gets installed

- A venv inside the clone at `<repo>/edge/.venv` (override with `PETIR_EDGE_PREFIX`) with `petir-edge` + `petir-contracts`. The dashboard build toolchain (Node, web) is **not** installed — the edge stays lightweight.
- Additive DB objects: `meta`, `sync_state`, `change_seq` + triggers (see [edge-migration.md](./edge-migration.md)).
- `petir-sync.service` (Type=oneshot) + `petir-sync.timer` (`OnUnitActiveSec=15s`). The service unit is **generated** by `install-edge-systemd.sh` from this machine's real layout (service user = the invoking sudo user, e.g. `pi`; paths = the clone). No `/opt` or special-user assumptions.

## Steps

### 1. Configure

```bash
cp edge/.env.example edge/.env
# edit edge/.env: SERVER_URL, NODE_ID, NODE_TOKEN, EDGE_DB_PATH
# for the guarded first production sync only: STRICT_FIRST_SYNC=true
```

`EDGE_DB_PATH` points at the live DB: `/home/pi/weather-edge/data/db/weather_edge.db`.

`STRICT_FIRST_SYNC` defaults to `false` for backward compatibility. Set it to
`true` for the first production sync when any partial/rejected ACK must stop the
run before the next table without advancing the local cursor. A full ACK must
have `status=accepted`, an empty `rejected` list, and an `accepted_cursor` equal
to the maximum `edge_id` or `change_seq` in the posted rows. After validating the
first sync, set it back to `false` if normal per-row quarantine is desired.

### 2. Inspect the live schema (read-only)

```bash
cd edge
python -m migrations.inspect /home/pi/weather-edge/data/db/weather_edge.db
```

Confirm the summary tables and their columns match expectations before migrating.

### 3. Bootstrap (venv + install + backup + migrate + dry-run)

```bash
scripts/bootstrap-edge.sh
```

This creates the venv, installs the packages, validates `.env`, runs the **backup-first** migration (`apply.py` writes `weather_edge.db.backup-<timestamp>`), and performs one dry-run sync cycle. The dry-run exit code is informational: `0` ok, `1` partial, `2` failed.

### 4. Install and enable the timer

```bash
sudo scripts/install-edge-systemd.sh
```

Installs the units, reloads systemd, and enables + starts **only** `petir-sync.timer`. It does not touch the ingest services.

### 5. Verify

```bash
# trigger one run immediately
sudo systemctl start petir-sync.service
journalctl -u petir-sync.service -n 50 --no-pager

# timer schedule
systemctl list-timers petir-sync.timer --no-pager

# confirm the ingest services are still running and untouched
systemctl is-active weather-ingest.service lightning-ingest.service
```

On the server, confirm data is arriving: the dashboard Health page (or `GET /api/ingest/runs`) should show recent runs for this `NODE_ID` with advancing cursors.

## Peringatan perangkat: heartbeat read-only

Bagian ini hanya berlaku setelah backend yang menyediakan `POST /api/warning/devices/heartbeat`
sudah berjalan. Endpoint ini menerima **node token** yang sama dengan sinkronisasi edge,
namun memiliki rate limit tersendiri. Ia tidak pernah mengambil antrean command atau melakukan
aktuasi.

### Prasyarat dan konfigurasi

1. Checkout Pi harus berada pada commit yang sudah diverifikasi dan memuat `edge/warning_status/`,
   `edge/systemd/petir-warning-status.*`, serta `scripts/install-warning-status-systemd.sh`.
2. `edge/.env` harus berada pada filesystem lokal Pi, dimiliki user service (mis. `pi`), dan mode
   **0600**. Jangan membuat, mencetak, atau mengirim `NODE_TOKEN` melalui terminal/log/chat.
3. Isi endpoint hanya melalui jalur HTTPS server yang telah digunakan edge:

   ```bash
   WARNING_STATUS_ENABLED=true
   WARNING_STATUS_SERVER_URL=https://api.example.invalid
   WARNING_STATUS_NODE_ID=petir2-nelayan-01
   WARNING_STATUS_INTERVAL_S=30
   EDGE_WARNING_ACTUATION_ENABLED=false
   ```

   Ganti URL contoh dengan endpoint produksi yang telah diverifikasi. Jangan menaruh token pada
   file systemd; reporter mengambilnya dari `.env` yang sudah ada.

### Instalasi additive dan verifikasi

```bash
# Validasi mode/owner tanpa menampilkan secret
stat -c '%U %a %n' edge/.env

# Instal hanya timer heartbeat; tidak menyentuh petir2-sync atau collector
sudo scripts/install-warning-status-systemd.sh

# Pastikan collector dan sync yang sudah ada tetap active
systemctl is-active petir2-lightning-collector.service petir2-sync.timer

# Cek timer baru dan satu log run. Jangan menjalankan command sirene/pending endpoint.
systemctl list-timers petir-warning-status.timer --no-pager
journalctl -u petir-warning-status.service -n 30 --no-pager
```

Reporter hanya mengamati collector, `/proc/asound/cards`, dan keberadaan gpiochip. Ia tidak
menguji relay/FORT/speaker secara fisik, tidak playback audio, serta tidak mengubah GPIO. Di
server, verifikasi dengan GET admin `/api/warning/devices?node=petir2-nelayan-01`; kelima device
harus memiliki `updatedAt` terbaru, sementara perangkat yang tidak diuji tetap `unknown`.

### Rollback heartbeat

Jika endpoint/error timer bermasalah, hentikan hanya timer heartbeat baru:

```bash
sudo systemctl disable --now petir-warning-status.timer
```

Collector dan `petir2-sync.timer` harus tetap berjalan. Setelah disabled, status di UI akan
berubah `unknown` paling lambat pada batas stale backend (default 120 detik).

## Rollback

Stop the new timer (the existing ingest services are unaffected):

```bash
sudo systemctl disable --now petir-sync.timer
```

To remove the units entirely:

```bash
sudo rm -f /etc/systemd/system/petir-sync.service /etc/systemd/system/petir-sync.timer
sudo systemctl daemon-reload
```

To revert the additive DB objects, follow the rollback section in [edge-migration.md](./edge-migration.md). The `change_seq` column is nullable and safe to leave in place; a full revert restores the timestamped backup created during bootstrap.

## Operational notes

- The worker is single-run: each timer tick runs one cycle and exits. There is no long-lived daemon.
- `SYNC_RUN_DEADLINE_S` is a hard wall-clock limit over the complete run,
  including local reads, all HTTP attempts, retry backoff, receipt reconciliation,
  and terminal accounting. The installed unit has `TimeoutStartSec=300`; source
  validation caps the configured deadline at `240` seconds, reserving 60 seconds
  for terminal SQLite accounting (the example default remains `45`).
- The installer sets `SYNC_RUNTIME_ROOT` to the release's exact `edge/` directory
  and launches with a replacement `PYTHONPATH` containing only that edge source
  and its checked-out contracts. The worker rejects a mismatched imported source.
- Before POST, the worker durably stores the exact canonical envelope and digest
  in `sync_pending_batches`. A lost ACK or hard deadline therefore leaves the
  cursor unchanged but allows the next timer tick to perform receipt-first
  reconciliation. If no receipt exists, only that same digest-verified envelope
  may use the server's idempotent POST contract.
- `failure.latch` is reserved for receipt/digest/cursor integrity conflicts. The
  worker checks it before opening the database or HTTP client; transient network
  ambiguity does not create this global latch.
- Cursor advance and deletion of the pending envelope commit in one local SQLite
  transaction after a validated ACK/receipt.
- Logs: `journalctl -u petir-sync.service`. Each run also writes a row to the local `sync_runs` table in the edge DB.
- In strict first-sync mode, an ambiguous timeout is never blindly replayed. The
  exact envelope is persisted, receipt lookup is attempted first on later ticks,
  and an exact retry is permitted only under the server's run/table/digest
  idempotency contract. Any content mismatch creates the integrity latch.
- `MAX_RETRIES` counts retries after the initial request. `MAX_RETRIES=0` makes
  exactly one request. Strict-mode ambiguous timeouts bypass retries; ordinary
  connection failures and retryable 5xx responses retain bounded retry behavior.
