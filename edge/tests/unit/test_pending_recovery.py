from __future__ import annotations

import sqlite3
from dataclasses import replace

from petir_contracts import SyncBatchResponse
from sync_worker import cursors, pending, run
from sync_worker.client import (
    AmbiguousBatchError,
    ReceiptNotFoundError,
    ReceiptUnavailableError,
)
from sync_worker.config import load_config

_CONFIG = {
    "SERVER_URL": "https://example.test",
    "NODE_ID": "node-1",
    "NODE_TOKEN": "token",
    "EDGE_DB_PATH": ":memory:",
}


def _ack(run_id: str) -> SyncBatchResponse:
    return SyncBatchResponse.model_validate(
        {
            "server_contract_version": "2.1.0",
            "run_id": run_id,
            "table": "system_events",
            "status": "accepted",
            "accepted": 1,
            "rejected": [],
            "accepted_cursor": {
                "strategy": "append",
                "last_edge_id": 1,
            },
        }
    )


def test_pending_envelope_survives_connection_reopen(tmp_path):
    db_path = tmp_path / "edge.db"
    envelope = {
        "contract_version": "2.1.0",
        "node_id": "node-1",
        "db_epoch": "22222222-2222-4222-8222-222222222222",
        "run_id": "11111111-1111-4111-8111-111111111111",
        "run": {"started_at_utc": "2026-01-01T00:00:00.000Z", "sequence": 1},
        "table": "system_events",
        "cursor": {"strategy": "append", "last_edge_id": 0},
        "rows": [{"edge_id": 1, "created_at_utc": "2026-01-01T00:00:00Z"}],
    }

    conn = sqlite3.connect(db_path)
    pending.ensure_pending_table(conn)
    pending.save(conn, envelope, "2026-01-01T00:00:00.000Z")
    conn.close()

    reopened = sqlite3.connect(db_path)
    try:
        item = pending.list_pending(reopened)[0]
        assert item.envelope == envelope
        assert item.table_name == "system_events"
        assert item.run_id == envelope["run_id"]
        assert item.request_digest == pending.envelope_digest(envelope)
    finally:
        reopened.close()


def test_receipt_clears_overlapped_pending_without_cursor_regression_or_double_count():
    conn = sqlite3.connect(":memory:")
    cursors.ensure_local_tables(conn)
    pending.ensure_pending_table(conn)
    envelope = {
        "contract_version": "2.1.0",
        "node_id": "node-1",
        "db_epoch": "22222222-2222-4222-8222-222222222222",
        "run_id": "11111111-1111-4111-8111-111111111111",
        "run": {"started_at_utc": "2026-01-01T00:00:00.000Z", "sequence": 1},
        "table": "system_events",
        "cursor": {"strategy": "append", "last_edge_id": 0},
        "rows": [{"edge_id": 1, "created_at_utc": "2026-01-01T00:00:00Z"}],
    }
    pending.save(conn, envelope, "2026-01-01T00:00:00.000Z")
    item = pending.list_pending(conn)[0]
    cursors.advance_cursor(
        conn,
        "system_events",
        run.CursorStrategy.append,
        2,
        2,
        "2026-01-01T00:00:01.000Z",
    )

    pending.resolve(conn, item, _ack(item.run_id), "2026-01-01T00:00:02.000Z")

    assert cursors.read_cursor(conn, "system_events", run.CursorStrategy.append) == 2
    assert conn.execute(
        "SELECT rows_sent FROM sync_state WHERE table_name='system_events'"
    ).fetchone() == (2,)
    assert pending.list_pending(conn) == []


def test_ambiguous_batch_recovers_on_next_tick_with_exact_persisted_envelope(
    monkeypatch, tmp_path
):
    db_path = tmp_path / "edge.db"
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    config = replace(
        load_config({**_CONFIG, "EDGE_DB_PATH": str(db_path)}),
        sync_failure_latch_path=str(latch_path),
    )

    monkeypatch.setattr(
        run.readers,
        "read_rows",
        lambda _conn, cfg, cursor: (
            [{"edge_id": 1, "created_at_utc": "2026-01-01T00:00:00Z"}]
            if cfg.name == "system_events" and cursor == 0
            else []
        ),
    )

    class FirstTickClient:
        def post_batch(self, *_args, **_kwargs):
            raise AmbiguousBatchError("lost ACK")

        def reconcile_ambiguous_batch(self, *_args, **_kwargs):
            raise ReceiptUnavailableError("receipt unavailable")

    conn = sqlite3.connect(db_path)
    try:
        assert run.run_once(config, FirstTickClient(), conn) == run.EXIT_FAILED
        stored = pending.list_pending(conn)
        assert len(stored) == 1
        original_envelope = stored[0].envelope
        assert (
            cursors.read_cursor(conn, "system_events", run.CursorStrategy.append) == 0
        )
        assert not latch_path.exists()
    finally:
        conn.close()

    class RecoveryClient:
        def __init__(self):
            self.replayed_envelope = None

        def reconcile_ambiguous_batch(self, envelope, **_kwargs):
            assert envelope == original_envelope
            raise ReceiptNotFoundError("receipt authoritatively absent")

        def post_batch(self, envelope, **_kwargs):
            assert envelope == original_envelope
            self.replayed_envelope = envelope
            return _ack(envelope["run_id"])

    recovery_client = RecoveryClient()
    reopened = sqlite3.connect(db_path)
    try:
        assert run.run_once(config, recovery_client, reopened) == run.EXIT_OK
        assert recovery_client.replayed_envelope == original_envelope
        assert pending.list_pending(reopened) == []
        assert (
            cursors.read_cursor(reopened, "system_events", run.CursorStrategy.append)
            == 1
        )
        assert (
            reopened.execute(
                "SELECT rows_sent FROM sync_state WHERE table_name = 'system_events'"
            ).fetchone()[0]
            == 1
        )
        assert not latch_path.exists()
    finally:
        reopened.close()


def test_receipt_integrity_conflict_remains_fail_closed(monkeypatch, tmp_path):
    db_path = tmp_path / "edge.db"
    latch_path = tmp_path / "sync" / "failure.latch"
    latch_path.parent.mkdir()
    config = replace(
        load_config({**_CONFIG, "EDGE_DB_PATH": str(db_path)}),
        sync_failure_latch_path=str(latch_path),
    )

    monkeypatch.setattr(
        run.readers,
        "read_rows",
        lambda _conn, cfg, cursor: (
            [{"edge_id": 1, "created_at_utc": "2026-01-01T00:00:00Z"}]
            if cfg.name == "system_events" and cursor == 0
            else []
        ),
    )

    class FirstTickClient:
        def post_batch(self, *_args, **_kwargs):
            raise AmbiguousBatchError("lost ACK")

        def reconcile_ambiguous_batch(self, *_args, **_kwargs):
            raise ReceiptUnavailableError("receipt unavailable")

    conn = sqlite3.connect(db_path)
    try:
        assert run.run_once(config, FirstTickClient(), conn) == run.EXIT_FAILED
    finally:
        conn.close()

    class ConflictClient:
        def reconcile_ambiguous_batch(self, *_args, **_kwargs):
            raise run.ReceiptIntegrityError("digest mismatch")

    reopened = sqlite3.connect(db_path)
    try:
        assert run.run_once(config, ConflictClient(), reopened) == run.EXIT_FAILED
        assert latch_path.read_text().startswith("reason=receipt_integrity_conflict\n")
        assert len(pending.list_pending(reopened)) == 1
        assert (
            cursors.read_cursor(reopened, "system_events", run.CursorStrategy.append)
            == 0
        )
    finally:
        reopened.close()


def test_transient_receipt_outage_skips_pending_table_but_allows_unrelated_stream(
    monkeypatch, tmp_path
):
    db_path = tmp_path / "edge.db"
    latch_path = tmp_path / "failure.latch"
    config = replace(load_config(_CONFIG), sync_failure_latch_path=str(latch_path))
    first = sqlite3.connect(db_path)

    class FirstClient:
        def post_batch(self, envelope, **_kwargs):
            raise AmbiguousBatchError("lost ACK")

        def reconcile_ambiguous_batch(self, envelope, **_kwargs):
            raise ReceiptUnavailableError("network down")

    monkeypatch.setattr(
        run.readers,
        "read_rows",
        lambda _conn, cfg, _cursor: (
            [{"edge_id": 1}] if cfg.name == "system_events" else []
        ),
    )
    try:
        assert run.run_once(config, FirstClient(), first) == run.EXIT_FAILED
    finally:
        first.close()

    second = sqlite3.connect(db_path)
    posted_tables: list[str] = []

    class SecondClient:
        def reconcile_ambiguous_batch(self, envelope, **_kwargs):
            assert envelope["table"] == "system_events"
            raise ReceiptUnavailableError("receipt endpoint unavailable")

        def post_batch(self, envelope, **_kwargs):
            posted_tables.append(envelope["table"])
            return SyncBatchResponse.model_validate(
                {
                    "server_contract_version": "2.1.0",
                    "run_id": envelope["run_id"],
                    "table": envelope["table"],
                    "status": "accepted",
                    "accepted": 1,
                    "rejected": [],
                    "accepted_cursor": {
                        "strategy": "summary",
                        "last_change_seq": 1,
                    },
                }
            )

    monkeypatch.setattr(
        run.readers,
        "read_rows",
        lambda _conn, cfg, _cursor: (
            [{"change_seq": 1}] if cfg.name == "weather_minute_summary" else []
        ),
    )
    try:
        assert run.run_once(config, SecondClient(), second) == run.EXIT_PARTIAL
        assert posted_tables == ["weather_minute_summary"]
        assert [item.table_name for item in pending.list_pending(second)] == [
            "system_events"
        ]
        assert (
            cursors.read_cursor(second, "system_events", run.CursorStrategy.append) == 0
        )
        assert (
            cursors.read_cursor(
                second, "weather_minute_summary", run.CursorStrategy.summary
            )
            == 1
        )
        assert not latch_path.exists()
    finally:
        second.close()
