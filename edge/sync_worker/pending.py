from __future__ import annotations

import hashlib
import json
import sqlite3
from dataclasses import dataclass
from typing import Any

from petir_contracts import CursorStrategy, SyncBatchResponse

from sync_worker import cursors

_PENDING_DDL = """
CREATE TABLE IF NOT EXISTS sync_pending_batches (
    run_id          TEXT NOT NULL,
    table_name      TEXT NOT NULL UNIQUE,
    db_epoch        TEXT NOT NULL,
    request_digest  TEXT NOT NULL,
    envelope_json   TEXT NOT NULL,
    attempts        INTEGER NOT NULL DEFAULT 0,
    last_error      TEXT,
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    PRIMARY KEY(run_id, table_name)
)
"""


class PendingIntegrityError(Exception):
    """Durable pending state does not match its immutable batch identity."""


@dataclass(frozen=True)
class PendingBatch:
    run_id: str
    table_name: str
    db_epoch: str
    request_digest: str
    envelope: dict[str, Any]
    attempts: int
    last_error: str | None
    created_at: str
    updated_at: str


def canonical_envelope(envelope: dict[str, Any]) -> str:
    return json.dumps(envelope, sort_keys=True, separators=(",", ":"))


def envelope_digest(envelope: dict[str, Any]) -> str:
    return hashlib.sha256(canonical_envelope(envelope).encode("utf-8")).hexdigest()


def ensure_pending_table(conn: sqlite3.Connection) -> None:
    conn.execute(_PENDING_DDL)
    conn.commit()


def save(conn: sqlite3.Connection, envelope: dict[str, Any], now: str) -> None:
    run_id = str(envelope.get("run_id", ""))
    table_name = str(envelope.get("table", ""))
    db_epoch = str(envelope.get("db_epoch", ""))
    if not run_id or not table_name or not db_epoch:
        raise PendingIntegrityError("pending batch lacks immutable identity")
    encoded = canonical_envelope(envelope)
    digest = hashlib.sha256(encoded.encode("utf-8")).hexdigest()
    existing = conn.execute(
        "SELECT run_id, db_epoch, request_digest FROM sync_pending_batches "
        "WHERE table_name = ?",
        (table_name,),
    ).fetchone()
    if existing is not None:
        if existing != (run_id, db_epoch, digest):
            raise PendingIntegrityError(
                f"table {table_name} already has a different pending batch"
            )
        return
    conn.execute(
        "INSERT INTO sync_pending_batches("
        "run_id, table_name, db_epoch, request_digest, envelope_json, "
        "created_at, updated_at"
        ") VALUES(?, ?, ?, ?, ?, ?, ?)",
        (run_id, table_name, db_epoch, digest, encoded, now, now),
    )
    conn.commit()


def _from_row(row: sqlite3.Row | tuple[Any, ...]) -> PendingBatch:
    values = tuple(row)
    envelope = json.loads(values[4])
    if not isinstance(envelope, dict):
        raise PendingIntegrityError("pending envelope is not an object")
    digest = envelope_digest(envelope)
    if digest != values[3]:
        raise PendingIntegrityError("pending envelope digest mismatch")
    if (
        str(envelope.get("run_id")) != values[0]
        or envelope.get("table") != values[1]
        or str(envelope.get("db_epoch")) != values[2]
    ):
        raise PendingIntegrityError("pending envelope identity mismatch")
    return PendingBatch(
        run_id=values[0],
        table_name=values[1],
        db_epoch=values[2],
        request_digest=values[3],
        envelope=envelope,
        attempts=int(values[5]),
        last_error=values[6],
        created_at=values[7],
        updated_at=values[8],
    )


def list_pending(conn: sqlite3.Connection) -> list[PendingBatch]:
    rows = conn.execute(
        "SELECT run_id, table_name, db_epoch, request_digest, envelope_json, "
        "attempts, last_error, created_at, updated_at "
        "FROM sync_pending_batches ORDER BY created_at, table_name"
    ).fetchall()
    return [_from_row(row) for row in rows]


def record_attempt(
    conn: sqlite3.Connection, item: PendingBatch, error: str | None, now: str
) -> None:
    conn.execute(
        "UPDATE sync_pending_batches SET attempts = attempts + 1, "
        "last_error = ?, updated_at = ? WHERE run_id = ? AND table_name = ?",
        (error, now, item.run_id, item.table_name),
    )
    conn.commit()


def resolve(
    conn: sqlite3.Connection,
    item: PendingBatch,
    response: SyncBatchResponse,
    acked_at: str,
) -> None:
    cursor = item.envelope.get("cursor")
    if not isinstance(cursor, dict):
        raise PendingIntegrityError("pending cursor is missing")
    strategy_value = cursor.get("strategy")
    try:
        strategy = CursorStrategy(strategy_value)
    except ValueError as exc:
        raise PendingIntegrityError("pending cursor strategy is invalid") from exc
    if strategy is CursorStrategy.append:
        base_value = cursor.get("last_edge_id")
        accepted_value = response.accepted_cursor.last_edge_id
    else:
        base_value = cursor.get("last_change_seq")
        accepted_value = response.accepted_cursor.last_change_seq
    if not isinstance(base_value, int) or isinstance(base_value, bool):
        raise PendingIntegrityError("pending base cursor is invalid")
    if accepted_value is None:
        raise PendingIntegrityError("pending ACK lacks accepted cursor")
    local_value = cursors.read_cursor(conn, item.table_name, strategy)
    if local_value < base_value:
        raise PendingIntegrityError(
            f"local cursor regressed while batch was pending: "
            f"expected_at_least={base_value} actual={local_value}"
        )

    with conn:
        if local_value < accepted_value:
            # A concurrent/legacy worker may already have advanced part of this
            # range. The immutable receipt proves the pending batch committed,
            # so finish the cursor without double-counting overlapping rows.
            cursors.advance_cursor(
                conn,
                item.table_name,
                strategy,
                accepted_value,
                response.accepted if local_value == base_value else 0,
                acked_at,
                commit=False,
            )
        deleted = conn.execute(
            "DELETE FROM sync_pending_batches WHERE run_id = ? AND table_name = ?",
            (item.run_id, item.table_name),
        ).rowcount
        if deleted != 1:
            raise PendingIntegrityError("pending batch disappeared during ACK commit")
