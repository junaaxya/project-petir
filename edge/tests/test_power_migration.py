from __future__ import annotations

import sqlite3

from migrations.apply import apply_migration


def test_power_migration_is_additive_and_idempotent(tmp_path):
    db = tmp_path / "edge.db"
    conn = sqlite3.connect(db)
    conn.execute("CREATE TABLE sentinel(id INTEGER PRIMARY KEY, value TEXT NOT NULL)")
    conn.execute("INSERT INTO sentinel(value) VALUES('keep-me')")
    conn.commit()
    conn.close()

    first = apply_migration(str(db), do_backup=False)
    second = apply_migration(str(db), do_backup=False)

    conn = sqlite3.connect(db)
    assert conn.execute("SELECT value FROM sentinel").fetchone()[0] == "keep-me"
    tables = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    assert {"power_samples", "power_minute_summary"} <= tables
    columns = {r[1] for r in conn.execute("PRAGMA table_info(power_minute_summary)")}
    assert {"change_seq", "energy_wh_last", "sensor_health", "calibration_status"} <= columns
    triggers = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='trigger'")}
    assert {"pms_change_seq_ins", "pms_change_seq_upd"} <= triggers
    conn.close()
    assert first["backup"] is None
    assert second["backup"] is None


def test_power_migration_evolves_populated_phase8e_summary_table(tmp_path):
    db = tmp_path / "edge-existing-power.db"
    conn = sqlite3.connect(db)
    conn.execute(
        "CREATE TABLE power_minute_summary ("
        "minute_utc TEXT NOT NULL, source TEXT NOT NULL, device TEXT NOT NULL, "
        "power_avg_w REAL, PRIMARY KEY(minute_utc, source, device))"
    )
    conn.execute(
        "INSERT INTO power_minute_summary(minute_utc, source, device, power_avg_w) "
        "VALUES('2026-11-28T09:00:00Z', 'sen0291', 'i2c-1:0x45', 1.25)"
    )
    conn.commit()
    conn.close()

    first = apply_migration(str(db), do_backup=False)
    second = apply_migration(str(db), do_backup=False)

    conn = sqlite3.connect(db)
    row = conn.execute(
        "SELECT minute_utc, power_avg_w, change_seq FROM power_minute_summary"
    ).fetchone()
    counter = conn.execute(
        "SELECT value FROM change_seq_counter WHERE table_name='power_minute_summary'"
    ).fetchone()[0]
    conn.close()
    assert row == ("2026-11-28T09:00:00Z", 1.25, 1)
    assert counter == 1
    assert first["added_column"] == ["power_minute_summary"]
    assert first["backfilled"]["power_minute_summary"] == 1
    assert second["backfilled"]["power_minute_summary"] == 0
