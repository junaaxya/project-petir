from __future__ import annotations

import httpx
import pytest

from warning_status.config import load_warning_status_config
from warning_status.reporter import build_payload, post_heartbeat


def base_env() -> dict[str, str]:
    return {
        "SERVER_URL": "https://petir2.invalid",
        "NODE_ID": "petir2-nelayan-01",
        "NODE_TOKEN": "secret-token",
        "EDGE_WARNING_ACTUATION_ENABLED": "false",
        "WARNING_STATUS_ENABLED": "true",
    }


def test_config_fails_closed_if_actuation_is_enabled():
    env = base_env()
    env["EDGE_WARNING_ACTUATION_ENABLED"] = "true"
    with pytest.raises(RuntimeError, match="must remain false"):
        load_warning_status_config(env)


def test_build_payload_is_read_only_and_truthful():
    services = {
        "petir2-lightning-collector.service": True,
    }

    payload = build_payload(
        "petir2-nelayan-01",
        service_active=lambda name: services.get(name, False),
        read_text=lambda path: (
            " 1 [Audio          ]: USB-Audio - KTMicro KT USB Audio"
            if path == "/proc/asound/cards"
            else ""
        ),
        path_exists=lambda path: path == "/dev/gpiochip0",
    )

    assert payload["nodeId"] == "petir2-nelayan-01"
    devices = payload["devices"]
    assert devices["soundcard"]["health"] == "ready"
    assert devices["as3935"]["health"] == "ready"
    assert devices["relay"]["health"] == "unknown"
    assert devices["speaker"]["health"] == "unknown"
    assert devices["fort"]["health"] == "unknown"
    assert "dinonaktifkan" in devices["relay"]["detail"].lower()


def test_post_heartbeat_refuses_when_opt_in_is_disabled():
    env = base_env()
    env["WARNING_STATUS_ENABLED"] = "false"
    config = load_warning_status_config(env)
    with pytest.raises(RuntimeError, match="must be true"):
        post_heartbeat(config, {"nodeId": config.node_id, "devices": {}})


def test_post_heartbeat_uses_node_token_and_validates_response():
    config = load_warning_status_config(base_env())
    seen: dict[str, object] = {}

    def handler(request: httpx.Request) -> httpx.Response:
        seen["path"] = request.url.path
        seen["auth"] = request.headers.get("authorization")
        body = {
            "nodeId": "petir2-nelayan-01",
            **{
                name: {"health": "unknown", "detail": "safe", "updatedAt": "2026-12-04T00:00:00Z"}
                for name in ("relay", "fort", "speaker", "soundcard", "as3935")
            },
        }
        return httpx.Response(200, json=body)

    payload = build_payload(
        config.node_id,
        service_active=lambda _name: False,
        read_text=lambda _path: "",
        path_exists=lambda _path: False,
    )
    client = httpx.Client(transport=httpx.MockTransport(handler))
    response = post_heartbeat(config, payload, client=client)

    assert config.enabled is True
    assert response.node_id == config.node_id
    assert seen == {
        "path": "/api/warning/devices/heartbeat",
        "auth": "Bearer secret-token",
    }
