from __future__ import annotations

import math
import os
from dataclasses import dataclass

# Production sync units reserve a 60-second accounting/latch margin after the
# worker deadline.  The release unit must therefore use TimeoutStartSec >= 300
# when this maximum is configured.
MAX_SYNC_RUN_DEADLINE_S = 240.0


@dataclass(frozen=True)
class Config:
    server_url: str
    node_id: str
    node_token: str
    edge_db_path: str
    request_timeout_s: float
    max_retries: int
    backoff_base_s: float
    backoff_cap_s: float
    strict_first_sync: bool = False
    power_sync_enabled: bool = False
    # Bounds the entire one-shot run, including ambiguous-outcome receipt lookup.
    # Keep this below systemd's TimeoutStartSec so the worker can persist a
    # deterministic failed/partial run record before the supervisor intervenes.
    sync_run_deadline_s: float = 45.0
    # Optional absolute edge directory that must contain this imported module.
    # A release wrapper sets it to prevent PYTHONPATH/check-out drift.
    sync_runtime_root: str | None = None
    # Integrity conflicts still fail closed. Transient ambiguity is retained in
    # SQLite as an immutable pending envelope and reconciled on later ticks.
    sync_failure_latch_path: str | None = None

    def __post_init__(self) -> None:
        if not math.isfinite(self.request_timeout_s) or self.request_timeout_s <= 0:
            raise ValueError("request_timeout_s must be finite and positive")
        if not math.isfinite(self.sync_run_deadline_s) or self.sync_run_deadline_s <= 0:
            raise ValueError("sync_run_deadline_s must be finite and positive")
        if self.sync_run_deadline_s > MAX_SYNC_RUN_DEADLINE_S:
            raise ValueError(
                f"sync_run_deadline_s must be <= {MAX_SYNC_RUN_DEADLINE_S:g} "
                "to remain below the production systemd accounting margin"
            )

    @property
    def sync_batch_url(self) -> str:
        return self.server_url.rstrip("/") + "/api/ingest/sync-batch"
    @property
    def sync_receipt_url(self) -> str:
        return self.server_url.rstrip("/") + "/api/ingest/sync-receipt"


def _require(name: str, env: dict[str, str]) -> str:
    value = env.get(name)
    if not value:
        raise RuntimeError(f"missing required environment variable: {name}")
    return value


def _boolean(name: str, env: dict[str, str], default: bool = False) -> bool:
    value = env.get(name)
    if value is None:
        return default
    normalized = value.strip().lower()
    if normalized in {"1", "true", "yes", "on"}:
        return True
    if normalized in {"0", "false", "no", "off"}:
        return False
    raise RuntimeError(f"invalid boolean environment variable: {name}")


def load_config(env: dict[str, str] | None = None) -> Config:
    env = dict(os.environ if env is None else env)
    return Config(
        server_url=_require("SERVER_URL", env),
        node_id=_require("NODE_ID", env),
        node_token=_require("NODE_TOKEN", env),
        edge_db_path=_require("EDGE_DB_PATH", env),
        request_timeout_s=float(env.get("REQUEST_TIMEOUT_S", "10")),
        max_retries=int(env.get("MAX_RETRIES", "3")),
        backoff_base_s=float(env.get("BACKOFF_BASE_S", "2")),
        backoff_cap_s=float(env.get("BACKOFF_CAP_S", "30")),
        strict_first_sync=_boolean("STRICT_FIRST_SYNC", env),
        power_sync_enabled=_boolean("POWER_SYNC_ENABLED", env),
        sync_run_deadline_s=float(env.get("SYNC_RUN_DEADLINE_S", "45")),
        sync_runtime_root=env.get("SYNC_RUNTIME_ROOT") or None,
        sync_failure_latch_path=env.get("SYNC_FAILURE_LATCH_PATH") or None,
    )
