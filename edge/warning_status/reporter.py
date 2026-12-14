from __future__ import annotations

import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import httpx
from petir_contracts import WarningDevicesResponse

from warning_status.config import WarningStatusConfig

LIGHTNING_COLLECTOR_SERVICE = "petir2-lightning-collector.service"


def _service_active(name: str) -> bool:
    result = subprocess.run(
        ["systemctl", "is-active", "--quiet", name],
        check=False,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    return result.returncode == 0


def _read_text(path: str) -> str:
    try:
        return Path(path).read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def build_payload(
    node_id: str,
    *,
    service_active: Callable[[str], bool] = _service_active,
    read_text: Callable[[str], str] = _read_text,
    path_exists: Callable[[str], bool] = lambda path: Path(path).exists(),
) -> dict[str, Any]:
    cards = read_text("/proc/asound/cards")
    has_soundcard = bool(cards.strip())
    collector_active = service_active(LIGHTNING_COLLECTOR_SERVICE)
    gpio_present = path_exists("/dev/gpiochip0")

    return {
        "nodeId": node_id,
        "devices": {
            "relay": {
                "health": "unknown",
                "detail": (
                    "GPIO tersedia; aktuasi dinonaktifkan dan relay fisik belum diuji."
                    if gpio_present
                    else "GPIO tidak terdeteksi; aktuasi tetap dinonaktifkan."
                ),
            },
            "fort": {
                "health": "unknown",
                "detail": "FORT tidak diperiksa; aktuasi fisik dinonaktifkan.",
            },
            "speaker": {
                "health": "unknown",
                "detail": "Speaker fisik tidak diperiksa dan tidak ada playback.",
            },
            "soundcard": {
                "health": "ready" if has_soundcard else "unknown",
                "detail": (
                    "Perangkat audio terdeteksi dari /proc/asound/cards tanpa playback."
                    if has_soundcard
                    else "Tidak ada perangkat audio yang terdeteksi secara pasif."
                ),
            },
            "as3935": {
                "health": "ready" if collector_active else "unknown",
                "detail": (
                    "Collector AS3935 aktif menurut systemd."
                    if collector_active
                    else "Collector AS3935 tidak aktif atau tidak ditemukan."
                ),
            },
        },
    }


def post_heartbeat(
    config: WarningStatusConfig,
    payload: dict[str, Any],
    *,
    client: httpx.Client | None = None,
) -> WarningDevicesResponse:
    if not config.enabled:
        raise RuntimeError("WARNING_STATUS_ENABLED must be true before posting heartbeat")
    own_client = client is None
    client = client or httpx.Client(timeout=config.request_timeout_s)
    try:
        response = client.post(
            config.heartbeat_url,
            json=payload,
            headers={"Authorization": f"Bearer {config.node_token}"},
        )
        response.raise_for_status()
        return WarningDevicesResponse.model_validate(response.json())
    finally:
        if own_client:
            client.close()
