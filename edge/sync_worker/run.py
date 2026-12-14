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
from datetime import datetime, timezone
from pathlib import Path

from petir_contracts import CONTRACT_VERSION, CursorStrategy

from sync_worker import cursors, readers, run_record
from sync_worker.client import (
    AmbiguousBatchError,
    BackpressureError,
    DeadlineExceededError,
    FatalBatchError,
    ReconciliationError,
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
    return (
        datetime.now(timezone.utc)
        .strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3]
        + "Z"
    )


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
    """Persist an ambiguity latch once; systemd then blocks automatic replay."""
    if not config.sync_failure_latch_path:
        logger.error("no sync failure latch path configured; replay protection unavailable")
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
    run_record.ensure_run_table(conn)
    db_epoch = cursors.get_or_create_db_epoch(conn)

    run_id = str(uuid.uuid4())
    deadline_context["run_id"] = run_id
    deadline_context["tables_synced"] = 0
    deadline_context["total_sent"] = 0
    deadline_context["total_rejected"] = 0
    started = _now_iso()
    run_record.start_run(conn, run_id, started)

    tables_synced = 0
    total_sent = 0
    total_rejected = 0
    had_failure = False
    error_detail: str | None = None
    sequence = 0

    for cfg in enabled_tables(config.power_sync_enabled):
        cursor_value = cursors.read_cursor(conn, cfg.name, cfg.strategy)
        rows = readers.read_rows(conn, cfg, cursor_value)
        if not rows:
            continue
        sequence += 1
        envelope = _build_envelope(
            config, db_epoch, run_id, cfg, cursor_value, rows, sequence
        )
        try:
            response = client.post_batch(envelope, deadline_at=deadline_at)
        except (RunDeadlineExceeded, DeadlineExceededError):
            _trip_failure_latch(config, "run_deadline_ambiguous", run_id)
            had_failure = True
            error_detail = _failure_detail("run deadline exhausted", cfg.name, cursor_value)
            _log_stop("run_deadline", cfg.name, cursor_value)
            break
        except AmbiguousBatchError:
            try:
                response = client.reconcile_ambiguous_batch(
                    envelope, deadline_at=deadline_at
                )
            except DeadlineExceededError:
                _trip_failure_latch(config, "run_deadline_ambiguous", run_id)
                had_failure = True
                error_detail = _failure_detail("run deadline exhausted", cfg.name, cursor_value)
                _log_stop("run_deadline", cfg.name, cursor_value)
                break
            except ReconciliationError:
                _trip_failure_latch(config, "ambiguous_post_unreconciled", run_id)
                had_failure = True
                error_detail = _failure_detail(
                    "ambiguous request outcome", cfg.name, cursor_value
                )
                _log_stop("ambiguous", cfg.name, cursor_value)
                break
            logger.info(
                "reconciled committed receipt table=%s local_cursor=%s",
                cfg.name,
                cursor_value,
            )
        except BackpressureError:
            had_failure = True
            error_detail = _failure_detail("server backpressure", cfg.name, cursor_value)
            _log_stop("backpressure", cfg.name, cursor_value)
            break
        except RetriableError:
            had_failure = True
            error_detail = _failure_detail("connection failure", cfg.name, cursor_value)
            _log_stop("connection_failure", cfg.name, cursor_value)
            break
        except FatalBatchError as exc:
            had_failure = True
            error_detail = _failure_detail(
                f"HTTP/ACK failure ({exc.status_code})",
                cfg.name,
                cursor_value,
                exc.accepted_cursor,
            )
            _log_stop(
                "http_or_ack_failure",
                cfg.name,
                cursor_value,
                exc.accepted_cursor,
            )
            break

        accepted_value = _accepted_value(response.accepted_cursor, cfg.strategy)
        if config.strict_first_sync and (
            response.status.value != "accepted" or response.rejected
        ):
            had_failure = True
            error_detail = _failure_detail(
                f"strict sync {response.status.value} ACK",
                cfg.name,
                cursor_value,
                accepted_value,
            )
            _log_stop(
                f"strict_{response.status.value}_ack",
                cfg.name,
                cursor_value,
                accepted_value,
            )
            break
        if config.strict_first_sync:
            logger.info(
                "strict sync ACK accepted table=%s local_cursor=%s "
                "server_accepted_cursor=%s rejected=0",
                cfg.name,
                cursor_value,
                accepted_value,
            )
        next_tables_synced = tables_synced + 1
        next_total_sent = total_sent + response.accepted
        next_total_rejected = total_rejected + len(response.rejected)
        deadline_context["pending_ack"] = {
            "cfg": cfg,
            "accepted_value": accepted_value,
            "tables_synced": next_tables_synced,
            "total_sent": next_total_sent,
            "total_rejected": next_total_rejected,
        }
        if accepted_value is not None:
            cursors.advance_cursor(
                conn,
                cfg.name,
                cfg.strategy,
                accepted_value,
                response.accepted,
                _now_iso(),
            )
        tables_synced = next_tables_synced
        total_sent = next_total_sent
        total_rejected = next_total_rejected
        deadline_context["tables_synced"] = tables_synced
        deadline_context["total_sent"] = total_sent
        deadline_context["total_rejected"] = total_rejected
        deadline_context.pop("pending_ack", None)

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
        _trip_failure_latch(
            config,
            "run_deadline_ambiguous",
            run_id if isinstance(run_id, str) else None,
        )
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
                "run deadline exhausted before worker completion; automatic replay latched",
            )
            return exit_code
        return EXIT_FAILED


def main() -> int:
    config = load_config()
    _verify_runtime_root(config)
    conn = sqlite3.connect(config.edge_db_path)
    client = SyncClient(config)
    try:
        return run_once(config, client, conn)
    finally:
        client.close()
        conn.close()


if __name__ == "__main__":
    sys.exit(main())
