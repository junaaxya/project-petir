from __future__ import annotations

import sqlite3
import time
from dataclasses import replace
from pathlib import Path
from unittest.mock import Mock

import pytest

from sync_worker import cursors, run
from sync_worker.config import load_config
from sync_worker.tables import enabled_tables


_CONFIG = {
    "SERVER_URL": "https://example.test",
    "NODE_ID": "node-1",
    "NODE_TOKEN": "token",
    "EDGE_DB_PATH": "/tmp/edge.db",
}


def test_runtime_root_accepts_the_imported_edge_directory():
    actual_edge_root = Path(run.__file__).resolve().parent.parent
    config = load_config({**_CONFIG, "SYNC_RUNTIME_ROOT": str(actual_edge_root)})
    run._verify_runtime_root(config)


def test_runtime_root_rejects_import_from_a_different_checkout(tmp_path):
    config = replace(load_config(_CONFIG), sync_runtime_root=str(tmp_path))
    with pytest.raises(RuntimeError, match="sync runtime source mismatch"):
        run._verify_runtime_root(config)


def test_main_blocks_all_network_work_when_integrity_latch_exists(
    monkeypatch, tmp_path
):
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    latch_path.write_text("reason=receipt_integrity_conflict\nrun_id=test\n")
    config = replace(
        load_config(_CONFIG), sync_failure_latch_path=str(latch_path)
    )
    monkeypatch.setattr(run, "load_config", lambda: config)
    monkeypatch.setattr(
        run,
        "SyncClient",
        lambda *_args, **_kwargs: (_ for _ in ()).throw(
            AssertionError("network client must not be created")
        ),
    )

    assert run.main() == run.EXIT_FAILED


def test_hard_run_deadline_interrupts_blocked_reader_and_closes_run(monkeypatch, tmp_path):
    conn = sqlite3.connect(tmp_path / "edge.db")
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    config = replace(
        load_config(_CONFIG),
        sync_run_deadline_s=0.05,
        sync_failure_latch_path=str(latch_path),
    )

    def blocked_reader(*_args, **_kwargs):
        time.sleep(0.2)
        return []

    monkeypatch.setattr(run.readers, "read_rows", blocked_reader)
    try:
        assert run.run_once(config, client=Mock(), conn=conn) == run.EXIT_FAILED
        row = conn.execute(
            "SELECT status, finished_at, error_detail FROM sync_runs ORDER BY started_at DESC LIMIT 1"
        ).fetchone()
        assert row[0] == "failed"
        assert row[1] is not None
        assert "deadline exhausted" in row[2]
        assert not latch_path.exists()
    finally:
        conn.close()



def test_deadline_resolves_cursor_ack_committed_before_accounting(tmp_path):
    conn = sqlite3.connect(tmp_path / "edge.db")
    config = load_config(_CONFIG)
    cfg = enabled_tables(config.power_sync_enabled)[0]
    try:
        cursors.ensure_local_tables(conn)
        cursors.advance_cursor(conn, cfg.name, cfg.strategy, 7, 2, "2026-01-01T00:00:00Z")
        context: dict[str, object] = {
            "tables_synced": 0,
            "total_sent": 0,
            "total_rejected": 0,
            "pending_ack": {
                "cfg": cfg,
                "accepted_value": 7,
                "tables_synced": 1,
                "total_sent": 2,
                "total_rejected": 0,
            },
        }
        run._resolve_pending_ack_accounting(conn, context)
        assert context["tables_synced"] == 1
        assert context["total_sent"] == 2
        assert "pending_ack" not in context
    finally:
        conn.close()



def test_unreconciled_ambiguous_post_is_durable_for_next_tick(monkeypatch, tmp_path):
    conn = sqlite3.connect(tmp_path / "edge.db")
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    config = replace(load_config(_CONFIG), sync_failure_latch_path=str(latch_path))

    class AmbiguousClient:
        def post_batch(self, *_args, **_kwargs):
            raise run.AmbiguousBatchError("lost ACK")

        def reconcile_ambiguous_batch(self, *_args, **_kwargs):
            raise run.ReceiptUnavailableError("receipt unavailable")

    monkeypatch.setattr(run.readers, "read_rows", lambda *_args, **_kwargs: [{"edge_id": 1}])
    try:
        context: dict[str, object] = {"run_id": None}
        assert run._run_once(config, AmbiguousClient(), conn, context) == run.EXIT_FAILED
        assert not latch_path.exists()
        assert conn.execute("SELECT COUNT(*) FROM sync_pending_batches").fetchone()[0] == 1
        assert cursors.read_cursor(conn, "system_events", run.CursorStrategy.append) == 0
    finally:
        conn.close()


def test_pre_alarm_budget_expiry_retains_durable_pending_batch(monkeypatch, tmp_path):
    conn = sqlite3.connect(tmp_path / "edge.db")
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    config = replace(load_config(_CONFIG), sync_failure_latch_path=str(latch_path))

    class DeadlineClient:
        def post_batch(self, *_args, **_kwargs):
            raise run.DeadlineExceededError("budget exhausted before request")

    monkeypatch.setattr(run.readers, "read_rows", lambda *_args, **_kwargs: [{"edge_id": 1}])
    try:
        context: dict[str, object] = {"run_id": None}
        assert run._run_once(config, DeadlineClient(), conn, context) == run.EXIT_FAILED
        assert not latch_path.exists()
        assert conn.execute("SELECT COUNT(*) FROM sync_pending_batches").fetchone()[0] == 1
        status, detail = conn.execute(
            "SELECT status, error_detail FROM sync_runs ORDER BY started_at DESC LIMIT 1"
        ).fetchone()
        assert status == "failed"
        assert "deadline exhausted" in detail
    finally:
        conn.close()
