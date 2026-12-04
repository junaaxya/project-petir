from __future__ import annotations

from datetime import UTC, datetime, timedelta

import pytest

from tests.conftest import NODE_ID, NODE_TOKEN


@pytest.fixture(autouse=True)
def _warning_access(client, monkeypatch):
    monkeypatch.setattr("app.settings.settings.admin_auth_mode", "api_key")
    monkeypatch.setattr("app.settings.settings.admin_api_key", "warning-admin-key")
    monkeypatch.setattr("app.settings.settings.operator_api_key", "")
    monkeypatch.setattr("app.settings.settings.warning_commands_enabled", False)
    monkeypatch.setattr("app.settings.settings.warning_device_stale_seconds", 120)
    client.headers.update({"X-API-Key": "warning-admin-key"})


def heartbeat_payload(node_id: str = NODE_ID) -> dict[str, object]:
    return {
        "nodeId": node_id,
        "devices": {
            "relay": {
                "health": "unknown",
                "detail": "GPIO tersedia; aktuasi dinonaktifkan dan belum diuji.",
            },
            "fort": {
                "health": "unknown",
                "detail": "FORT belum dikonfigurasi di edge.",
            },
            "speaker": {
                "health": "unknown",
                "detail": "Output audio ditemukan; speaker fisik belum diuji.",
            },
            "soundcard": {
                "health": "ready",
                "detail": "KTMicro KT USB Audio terdeteksi tanpa playback.",
            },
            "as3935": {
                "health": "ready",
                "detail": "Collector AS3935 aktif.",
            },
        },
    }


def post_heartbeat(client, payload: dict[str, object], token: str = NODE_TOKEN):
    return client.post(
        "/api/warning/devices/heartbeat",
        json=payload,
        headers={"Authorization": f"Bearer {token}"},
    )


def test_heartbeat_requires_node_auth_and_binding(client):
    missing = client.post(
        "/api/warning/devices/heartbeat",
        json=heartbeat_payload(),
        headers={},
    )
    assert missing.status_code == 401

    invalid = post_heartbeat(client, heartbeat_payload(), token="wrong-token")
    assert invalid.status_code == 401

    mismatch = post_heartbeat(client, heartbeat_payload("another-node"))
    assert mismatch.status_code == 403
    assert mismatch.json()["error"]["code"] == "WARNING_NODE_BINDING_MISMATCH"


def test_heartbeat_is_available_while_commands_are_disabled(client, session):
    from sqlalchemy import func, select

    from app.models.warning import WarningDeviceStatus

    response = post_heartbeat(client, heartbeat_payload())
    assert response.status_code == 200
    body = response.json()
    assert body["nodeId"] == NODE_ID
    assert body["soundcard"]["health"] == "ready"
    assert body["relay"]["health"] == "unknown"
    timestamps = {body[name]["updatedAt"] for name in body if name != "nodeId"}
    assert len(timestamps) == 1

    # A repeated heartbeat must atomically update the same five rows, never append.
    repeated = post_heartbeat(client, heartbeat_payload())
    assert repeated.status_code == 200
    assert (
        session.execute(
            select(func.count()).select_from(WarningDeviceStatus).where(
                WarningDeviceStatus.node_id == NODE_ID
            )
        ).scalar_one()
        == 5
    )

    readback = client.get(f"/api/warning/devices?node={NODE_ID}")
    assert readback.status_code == 200
    assert readback.json()["as3935"]["health"] == "ready"


def test_heartbeat_requires_exactly_all_known_devices(client):
    payload = heartbeat_payload()
    payload["devices"].pop("fort")  # type: ignore[union-attr]
    missing = post_heartbeat(client, payload)
    assert missing.status_code == 422

    payload = heartbeat_payload()
    payload["devices"]["extra"] = {"health": "ready", "detail": "no"}  # type: ignore[index]
    extra = post_heartbeat(client, payload)
    assert extra.status_code == 422


def test_heartbeat_rate_limit_is_separate_from_ingest(client, monkeypatch):
    from app.ingest.auth import _warning_heartbeat_limiter

    monkeypatch.setattr(_warning_heartbeat_limiter, "_max", 1)
    first = post_heartbeat(client, heartbeat_payload())
    second = post_heartbeat(client, heartbeat_payload())
    assert first.status_code == 200
    assert second.status_code == 429
    assert second.json()["error"]["code"] == "BACKPRESSURE"


def test_stale_device_status_is_reported_as_unknown(client, session, monkeypatch):
    from app.models.warning import WarningDeviceStatus

    current = datetime(2026, 12, 4, tzinfo=UTC)
    monkeypatch.setattr("app.services.warning.now_utc", lambda: current)
    for device in ("relay", "fort", "speaker", "soundcard", "as3935"):
        session.add(
            WarningDeviceStatus(
                node_id=NODE_ID,
                device=device,
                health="ready",
                detail="old status",
                updated_at=current - timedelta(seconds=120),
            )
        )
    session.commit()

    response = client.get(f"/api/warning/devices?node={NODE_ID}")
    assert response.status_code == 200
    for device in ("relay", "fort", "speaker", "soundcard", "as3935"):
        assert response.json()[device]["health"] == "unknown"
        assert "kedaluwarsa" in response.json()[device]["detail"].lower()
        assert response.json()[device]["updatedAt"] is not None


def test_device_status_remains_fresh_strictly_before_stale_boundary(client, session, monkeypatch):
    from app.models.warning import WarningDeviceStatus

    current = datetime(2026, 12, 4, tzinfo=UTC)
    monkeypatch.setattr("app.services.warning.now_utc", lambda: current)
    for device in ("relay", "fort", "speaker", "soundcard", "as3935"):
        session.add(
            WarningDeviceStatus(
                node_id=NODE_ID,
                device=device,
                health="ready",
                detail="fresh status",
                updated_at=current - timedelta(seconds=119, microseconds=999999),
            )
        )
    session.commit()

    response = client.get(f"/api/warning/devices?node={NODE_ID}")
    assert response.status_code == 200
    assert response.json()["relay"]["health"] == "ready"
