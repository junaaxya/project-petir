from __future__ import annotations

import logging
import os
import signal
import sqlite3
import sys
import threading
import time
import uuid
from contextlib import contextmanager
from datetime import UTC, datetime
from pathlib import Path

from petir_contracts import CONTRACT_VERSION, CursorStrategy

from sync_worker import cursors, pending, readers, run_record
from sync_worker.client import (
    AmbiguousBatchError,
    BackpressureError,
    DeadlineExceededError,
    FatalBatchError,
    ReceiptIntegrityError,
    ReceiptLookupFatalError,
    ReceiptNotFoundError,
    ReceiptUnavailableError,
    RetriableError,
    SyncClient,
)
from sync_worker.config import Config, load_config
from sync_worker.tables import TableConfig, enabled_tables

EXIT_OK = 0
EXIT_PARTIAL = 1
EXIT_FAILED = 2

logger = logging.getLogger(__name__)


def _now_iso() -> str:
    return datetime.now(UTC).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _build_envelope(
    config: Config,
    db_epoch: str,
    run_id: str,
    cfg: TableConfig,
    cursor_value: int,
    rows: list[dict],
    sequence: int,
) -> dict:
    if cfg.strategy is CursorStrategy.append:
        cursor = {"strategy": "append", "last_edge_id": cursor_value}
    else:
        cursor = {"strategy": "summary", "last_change_seq": cursor_value}
    return {
        "contract_version": CONTRACT_VERSION,
        "node_id": config.node_id,
        "db_epoch": db_epoch,
        "run_id": run_id,
        "run": {"started_at_utc": _now_iso(), "sequence": sequence},
        "table": cfg.name,
        "cursor": cursor,
        "rows": rows,
    }


def _accepted_value(response_cursor, strategy: CursorStrategy) -> int | None:
    if strategy is CursorStrategy.append:
        return response_cursor.last_edge_id
    return response_cursor.last_change_seq


def _failure_detail(
    outcome: str,
    table: str,
    local_cursor: int,
    server_cursor: int | None = None,
) -> str:
    detail = f"{outcome}; table={table}; local_cursor={local_cursor}"
    if server_cursor is not None:
        detail += f"; server_accepted_cursor={server_cursor}"
    return detail + "; cursor unchanged; verify server state before retry"


def _log_stop(
    outcome: str,
    table: str,
    local_cursor: int,
    server_cursor: int | None = None,
) -> None:
    logger.warning(
        "sync stopped outcome=%s table=%s local_cursor=%s "
        "server_accepted_cursor=%s cursor_unchanged=true "
        "guidance=verify_server_state_before_retry",
        outcome,
        table,
        local_cursor,
        server_cursor if server_cursor is not None else "unknown",
    )


def _trip_failure_latch(config: Config, reason: str, run_id: str | None) -> None:
    """Persist a terminal integrity latch; main() blocks later network work."""
    if not config.sync_failure_latch_path:
        logger.error(
            "no sync failure latch path configured; replay protection unavailable"
        )
        return
    path = Path(config.sync_failure_latch_path)
    try:
        fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    except FileExistsError:
        return
    except OSError:
        logger.exception("unable to create sync failure latch path=%s", path)
        return
    try:
        os.write(fd, f"reason={reason}\nrun_id={run_id or 'unknown'}\n".encode())
    finally:
        os.close(fd)


class RunDeadlineExceeded(Exception):
    pass


@contextmanager
def _enforce_run_deadline(seconds: float):
    """Interrupt the single-run worker at an actual wall-clock deadline on Linux."""
    if threading.current_thread() is not threading.main_thread():
        yield
        return

    def on_alarm(_signum: int, _frame: object) -> None:
        raise RunDeadlineExceeded("sync run deadline exhausted")

    previous_handler = signal.signal(signal.SIGALRM, on_alarm)
    started_at = time.monotonic()
    previous_delay, previous_interval = signal.setitimer(signal.ITIMER_REAL, seconds)
    try:
        yield
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous_handler)
        if previous_delay > 0:
            remaining = max(0.0, previous_delay - (time.monotonic() - started_at))
            signal.setitimer(signal.ITIMER_REAL, remaining, previous_interval)


def _verify_runtime_root(config: Config) -> None:
    """Fail closed when a release wrapper imports this worker from another checkout."""
    if not config.sync_runtime_root:
        return
    expected = Path(config.sync_runtime_root).resolve()
    actual = Path(__file__).resolve().parent.parent
    if actual != expected:
        raise RuntimeError(
            f"sync runtime source mismatch: expected={expected} actual={actual}"
        )


def _resolve_pending_ack_accounting(
    conn: sqlite3.Connection, deadline_context: dict[str, object]
) -> None:
    """Resolve an ACK interrupted between cursor commit and Python accounting."""
    pending = deadline_context.pop("pending_ack", None)
    if not isinstance(pending, dict):
        return
    cfg = pending["cfg"]
    accepted_value = pending["accepted_value"]
    if not isinstance(cfg, TableConfig) or not isinstance(accepted_value, int):
        return
    if cursors.read_cursor(conn, cfg.name, cfg.strategy) != accepted_value:
        return
    deadline_context["tables_synced"] = pending["tables_synced"]
    deadline_context["total_sent"] = pending["total_sent"]
    deadline_context["total_rejected"] = pending["total_rejected"]


def _context_int(deadline_context: dict[str, object], key: str) -> int:
    value = deadline_context.get(key)
    return value if isinstance(value, int) else 0


def _run_once(
    config: Config,
    client: SyncClient,
    conn: sqlite3.Connection,
    deadline_context: dict[str, object],
) -> int:
    deadline_at = time.monotonic() + config.sync_run_deadline_s
    cursors.ensure_local_tables(conn)
    pending.ensure_pending_table(conn)
    run_record.ensure_run_table(conn)
    db_epoch = cursors.get_or_create_db_epoch(conn)

    run_id = str(uuid.uuid4())
    deadline_context.update(
        run_id=run_id, tables_synced=0, total_sent=0, total_rejected=0
    )
    run_record.start_run(conn, run_id, _now_iso())

    tables_synced = total_sent = total_rejected = 0
    had_failure = False
    global_stop = False
    stop_network = False
    error_detail: str | None = None
    sequence = 0
    blocked_tables: set[str] = set()

    def account_response(item: pending.PendingBatch, response) -> None:
        nonlocal tables_synced, total_sent, total_rejected
        cursor = item.envelope.get("cursor", {})
        strategy = cursor.get("strategy") if isinstance(cursor, dict) else None
        local_cursor = (
            cursor.get("last_edge_id", 0)
            if strategy == "append"
            else cursor.get("last_change_seq", 0)
        )
        accepted_value = _accepted_value(
            response.accepted_cursor,
            CursorStrategy(strategy),
        )
        if config.strict_first_sync and (
            response.status.value != "accepted" or response.rejected
        ):
            _log_stop(
                f"strict_{response.status.value}_ack",
                item.table_name,
                int(local_cursor or 0),
                accepted_value,
            )
            raise pending.PendingIntegrityError(
                _failure_detail(
                    f"strict sync {response.status.value} ACK",
                    item.table_name,
                    int(local_cursor or 0),
                    accepted_value,
                )
            )
        if config.strict_first_sync:
            logger.info(
                "strict sync ACK accepted table=%s local_cursor=%s "
                "server_accepted_cursor=%s rejected=0",
                item.table_name,
                local_cursor,
                accepted_value,
            )
        pending.resolve(conn, item, response, _now_iso())
        blocked_tables.discard(item.table_name)
        tables_synced += 1
        total_sent += response.accepted
        total_rejected += len(response.rejected)
        deadline_context.update(
            tables_synced=tables_synced,
            total_sent=total_sent,
            total_rejected=total_rejected,
        )

    try:
        durable_items = pending.list_pending(conn)
    except pending.PendingIntegrityError as exc:
        _trip_failure_latch(config, "pending_state_integrity_conflict", run_id)
        durable_items = []
        had_failure = True
        global_stop = True
        error_detail = f"pending state integrity conflict: {exc}"

    blocked_tables.update(item.table_name for item in durable_items)

    # Receipt GET is always attempted first. If it is absent, only the exact
    # digest-verified envelope may use the server's idempotent POST contract.
    for item in durable_items:
        if global_stop or stop_network:
            break
        try:
            if (
                item.envelope.get("node_id") != config.node_id
                or item.db_epoch != db_epoch
            ):
                raise pending.PendingIntegrityError(
                    "pending node or database epoch does not match current runtime"
                )
            try:
                response = client.reconcile_ambiguous_batch(
                    item.envelope, deadline_at=deadline_at
                )
                logger.info(
                    "recovered durable receipt run_id=%s table=%s",
                    item.run_id,
                    item.table_name,
                )
            except ReceiptNotFoundError:
                response = client.post_batch(item.envelope, deadline_at=deadline_at)
                logger.info(
                    "completed exact idempotent pending batch run_id=%s table=%s",
                    item.run_id,
                    item.table_name,
                )
            account_response(item, response)
        except (RunDeadlineExceeded, DeadlineExceededError, AmbiguousBatchError) as exc:
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            error_detail = (
                f"pending reconciliation remains ambiguous; table={item.table_name}; "
                "durable envelope retained"
            )
        except (BackpressureError, RetriableError) as exc:
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            error_detail = (
                f"pending reconciliation unavailable; table={item.table_name}; "
                "durable envelope retained"
            )
        except ReceiptUnavailableError as exc:
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            error_detail = (
                f"pending receipt temporarily unavailable; table={item.table_name}; "
                "durable envelope retained"
            )
        except ReceiptLookupFatalError as exc:
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            stop_network = True
            error_detail = (
                f"pending receipt lookup rejected; table={item.table_name}; "
                "durable envelope retained"
            )
        except (ReceiptIntegrityError, pending.PendingIntegrityError) as exc:
            _trip_failure_latch(config, "receipt_integrity_conflict", item.run_id)
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            global_stop = True
            error_detail = (
                str(exc)
                if "cursor unchanged" in str(exc)
                else f"receipt integrity conflict; table={item.table_name}"
            )
        except FatalBatchError as exc:
            pending.record_attempt(conn, item, str(exc), _now_iso())
            had_failure = True
            if exc.status_code in {200, 409}:
                _trip_failure_latch(config, "pending_batch_fatal_conflict", item.run_id)
                global_stop = True
            else:
                stop_network = True
            error_detail = (
                f"pending HTTP/ACK failure ({exc.status_code}); "
                f"table={item.table_name}; durable envelope retained"
            )

    for cfg in enabled_tables(config.power_sync_enabled):
        if global_stop or stop_network:
            break
        if cfg.name in blocked_tables:
            continue
        cursor_value = cursors.read_cursor(conn, cfg.name, cfg.strategy)
        rows = readers.read_rows(conn, cfg, cursor_value)
        if not rows:
            continue
        sequence += 1
        envelope = _build_envelope(
            config, db_epoch, run_id, cfg, cursor_value, rows, sequence
        )
        try:
            # Persist before any potentially mutating network operation.
            pending.save(conn, envelope, _now_iso())
            blocked_tables.add(cfg.name)
            item = next(
                candidate
                for candidate in pending.list_pending(conn)
                if candidate.run_id == run_id and candidate.table_name == cfg.name
            )
            try:
                response = client.post_batch(envelope, deadline_at=deadline_at)
            except AmbiguousBatchError:
                try:
                    response = client.reconcile_ambiguous_batch(
                        envelope, deadline_at=deadline_at
                    )
                except ReceiptUnavailableError as exc:
                    pending.record_attempt(conn, item, str(exc), _now_iso())
                    had_failure = True
                    error_detail = _failure_detail(
                        "ambiguous request retained for automatic reconciliation",
                        cfg.name,
                        cursor_value,
                    )
                    _log_stop("ambiguous_pending", cfg.name, cursor_value)
                    break
                logger.info(
                    "reconciled committed receipt table=%s local_cursor=%s",
                    cfg.name,
                    cursor_value,
                )
            account_response(item, response)
        except (RunDeadlineExceeded, DeadlineExceededError) as exc:
            try:
                current = next(
                    candidate
                    for candidate in pending.list_pending(conn)
                    if candidate.run_id == run_id and candidate.table_name == cfg.name
                )
                pending.record_attempt(conn, current, str(exc), _now_iso())
            except (StopIteration, pending.PendingIntegrityError):
                pass
            had_failure = True
            error_detail = _failure_detail(
                "run deadline exhausted; durable envelope retained",
                cfg.name,
                cursor_value,
            )
            _log_stop("run_deadline_pending", cfg.name, cursor_value)
            break
        except ReceiptLookupFatalError:
            had_failure = True
            stop_network = True
            error_detail = _failure_detail(
                "receipt lookup rejected; durable envelope retained",
                cfg.name,
                cursor_value,
            )
            break
        except (ReceiptIntegrityError, pending.PendingIntegrityError) as exc:
            _trip_failure_latch(config, "receipt_integrity_conflict", run_id)
            had_failure = True
            global_stop = True
            error_detail = (
                str(exc)
                if "cursor unchanged" in str(exc)
                else f"receipt integrity conflict; table={cfg.name}: {exc}"
            )
            break
        except BackpressureError:
            had_failure = True
            error_detail = _failure_detail(
                "server backpressure", cfg.name, cursor_value
            )
            _log_stop("backpressure", cfg.name, cursor_value)
            break
        except RetriableError:
            had_failure = True
            error_detail = _failure_detail("connection failure", cfg.name, cursor_value)
            _log_stop("connection_failure", cfg.name, cursor_value)
            break
        except FatalBatchError as exc:
            had_failure = True
            if exc.status_code in {200, 409}:
                _trip_failure_latch(config, "batch_fatal_conflict", run_id)
                global_stop = True
            else:
                stop_network = True
            error_detail = _failure_detail(
                f"HTTP/ACK failure ({exc.status_code})",
                cfg.name,
                cursor_value,
                exc.accepted_cursor,
            )
            _log_stop(
                "http_or_ack_failure", cfg.name, cursor_value, exc.accepted_cursor
            )
            break

    if had_failure:
        exit_code = EXIT_FAILED if tables_synced == 0 else EXIT_PARTIAL
        status = "failed" if tables_synced == 0 else "partial"
    elif total_rejected > 0:
        exit_code = EXIT_PARTIAL
        status = "partial"
    else:
        exit_code = EXIT_OK
        status = "ok"

    run_record.finish_run(
        conn,
        run_id,
        _now_iso(),
        status,
        tables_synced,
        total_sent,
        total_rejected,
        exit_code,
        error_detail,
    )
    deadline_context["run_id"] = None
    return exit_code


def run_once(config: Config, client: SyncClient, conn: sqlite3.Connection) -> int:
    """Run one cycle with a hard wall-clock deadline and terminal run record."""
    deadline_context: dict[str, object] = {"run_id": None}
    try:
        with _enforce_run_deadline(config.sync_run_deadline_s):
            return _run_once(config, client, conn, deadline_context)
    except RunDeadlineExceeded:
        _resolve_pending_ack_accounting(conn, deadline_context)
        run_id = deadline_context["run_id"]
        tables_synced = _context_int(deadline_context, "tables_synced")
        total_sent = _context_int(deadline_context, "total_sent")
        total_rejected = _context_int(deadline_context, "total_rejected")
        logger.error("sync run deadline exhausted before completion run_id=%s", run_id)
        try:
            pending_count = conn.execute(
                "SELECT COUNT(*) FROM sync_pending_batches"
            ).fetchone()[0]
        except sqlite3.OperationalError:
            pending_count = 0
        if isinstance(run_id, str):
            status = "partial" if tables_synced else "failed"
            exit_code = EXIT_PARTIAL if tables_synced else EXIT_FAILED
            run_record.finish_run(
                conn,
                run_id,
                _now_iso(),
                status,
                tables_synced,
                total_sent,
                total_rejected,
                exit_code,
                (
                    "run deadline exhausted; durable pending envelope retained"
                    if pending_count
                    else "run deadline exhausted before any pending network operation"
                ),
            )
            return exit_code
        return EXIT_FAILED


def main() -> int:
    config = load_config()
    _verify_runtime_root(config)
    if config.sync_failure_latch_path and Path(config.sync_failure_latch_path).exists():
        logger.error(
            "sync integrity latch exists; manual reconciliation required path=%s",
            config.sync_failure_latch_path,
        )
        return EXIT_FAILED
    conn = sqlite3.connect(config.edge_db_path)
    client = SyncClient(config)
    try:
        return run_once(config, client, conn)
    finally:
        client.close()
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
