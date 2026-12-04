from __future__ import annotations

from warning_status.config import load_warning_status_config
from warning_status.reporter import build_payload, post_heartbeat


def main() -> int:
    config = load_warning_status_config()
    if not config.enabled:
        return 0
    post_heartbeat(config, build_payload(config.node_id))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
