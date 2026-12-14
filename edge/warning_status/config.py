from __future__ import annotations

import os
from dataclasses import dataclass


@dataclass(frozen=True)
class WarningStatusConfig:
    enabled: bool
    server_url: str
    node_id: str
    node_token: str
    request_timeout_s: float
    actuation_enabled: bool

    @property
    def heartbeat_url(self) -> str:
        return self.server_url.rstrip("/") + "/api/warning/devices/heartbeat"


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


def load_warning_status_config(env: dict[str, str] | None = None) -> WarningStatusConfig:
    env = dict(os.environ if env is None else env)
    enabled = _boolean("WARNING_STATUS_ENABLED", env, default=False)
    actuation_enabled = _boolean("EDGE_WARNING_ACTUATION_ENABLED", env, default=False)
    if actuation_enabled:
        raise RuntimeError("EDGE_WARNING_ACTUATION_ENABLED must remain false")
    return WarningStatusConfig(
        enabled=enabled,
        server_url=_require("SERVER_URL", env),
        node_id=_require("NODE_ID", env),
        node_token=_require("NODE_TOKEN", env),
        request_timeout_s=float(env.get("WARNING_STATUS_REQUEST_TIMEOUT_S", "10")),
        actuation_enabled=actuation_enabled,
    )
