from __future__ import annotations

import io
import wave
from datetime import UTC, datetime

import pytest

from tests.conftest import NODE_ID, NODE_TOKEN


@pytest.fixture(autouse=True)
def _admin_warning_access(client, monkeypatch, tmp_path):
    monkeypatch.setattr("app.settings.settings.admin_auth_mode", "api_key")
    monkeypatch.setattr("app.settings.settings.admin_api_key", "warning-admin-key")
    monkeypatch.setattr(
        "app.settings.settings.operator_api_key", "warning-operator-key"
    )
    monkeypatch.setattr("app.settings.settings.siren_audit_enabled", True)
    monkeypatch.setattr("app.settings.settings.warning_commands_enabled", True)
    monkeypatch.setattr(
        "app.settings.settings.warning_audio_dir", str(tmp_path / "audio")
    )
    client.headers.update({"X-API-Key": "warning-admin-key"})


def ready_node(session) -> None:
    from app.models.registry import EdgeNode

    node = session.get(EdgeNode, NODE_ID)
    node.last_seen_utc = datetime.now(UTC)
    node.enabled = True
    session.commit()


def wav_bytes(seconds: float = 0.1, rate: int = 8000) -> bytes:
    output = io.BytesIO()
    with wave.open(output, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(b"\0\0" * int(rate * seconds))
    return output.getvalue()


def test_warning_routes_are_admin_only(client, session):
    ready_node(session)
    operator = client.get(
        f"/api/warning/devices?node={NODE_ID}",
        headers={"X-API-Key": "warning-operator-key"},
    )
    assert operator.status_code == 403
    client.headers.pop("X-API-Key")
    anonymous = client.get(f"/api/warning/devices?node={NODE_ID}")
    assert anonymous.status_code == 401


def test_activation_queues_without_calling_node_and_machine_polls(client, session):
    ready_node(session)
    created = client.post(
        "/api/warning/activations",
        json={
            "nodeId": NODE_ID,
            "mode": "siren",
            "sirenDurationSec": 10,
            "volume": 80,
            "reason": "uji antrean tanpa eksekusi perangkat",
        },
    )
    assert created.status_code == 201
    activation = created.json()
    assert activation["result"] == "queued"
    assert activation["timeline"][0]["status"] == "queued"

    client.headers.pop("X-API-Key")
    pending = client.get(
        "/api/siren/commands/pending?limit=5",
        headers={"Authorization": f"Bearer {NODE_TOKEN}"},
    )
    assert pending.status_code == 200
    item = pending.json()["items"][0]
    assert item["requestId"] == activation["id"]
    assert item["command"]["type"] == "warning_activation"
    assert item["command"]["nodeId"] == NODE_ID

    callback = client.post(
        "/api/siren/commands/status",
        json={
            "requestId": activation["id"],
            "nodeId": NODE_ID,
            "status": "acknowledged",
            "message": "diterima executor test",
        },
        headers={"Authorization": f"Bearer {NODE_TOKEN}"},
    )
    assert callback.status_code == 200
    assert callback.json()["result"] == "acknowledged"


def test_activation_rejects_offline_node_and_enforces_bounds(client):
    offline = client.post(
        "/api/warning/activations",
        json={
            "nodeId": NODE_ID,
            "mode": "siren",
            "sirenDurationSec": 10,
            "volume": 80,
            "reason": "offline",
        },
    )
    assert offline.status_code == 409
    assert offline.json()["error"]["code"] == "WARNING_NODE_OFFLINE"

    invalid = client.post(
        "/api/warning/activations",
        json={
            "nodeId": NODE_ID,
            "mode": "siren",
            "sirenDurationSec": 61,
            "volume": 101,
            "reason": "invalid",
        },
    )
    assert invalid.status_code == 422


def test_activation_cooldown_and_stop_queue(client, session):
    ready_node(session)
    payload = {
        "nodeId": NODE_ID,
        "mode": "siren",
        "sirenDurationSec": 5,
        "volume": 50,
        "reason": "uji cooldown",
    }
    first = client.post("/api/warning/activations", json=payload)
    assert first.status_code == 201
    second = client.post("/api/warning/activations", json=payload)
    assert second.status_code == 409
    assert second.json()["error"]["code"] == "WARNING_COOLDOWN_ACTIVE"

    stopped = client.post(f"/api/warning/activations/{first.json()['id']}/stop")
    assert stopped.status_code == 200
    assert stopped.json()["stopRequestedAt"] is not None

    client.headers.pop("X-API-Key")
    pending = client.get(
        "/api/siren/commands/pending?limit=5",
        headers={"Authorization": f"Bearer {NODE_TOKEN}"},
    )
    assert pending.status_code == 200
    assert pending.json()["items"][0]["command"]["type"] == "warning_stop"


def test_auto_settings_fail_closed_until_prior_validation(client, session):
    ready_node(session)
    base = {
        "enabled": True,
        "shadowMode": True,
        "radiusKm": 20,
        "cooldownMin": 10,
        "volume": 80,
        "presetId": None,
        "validationStatus": "validated",
    }
    direct_enable = client.put(f"/api/warning/auto-settings?node={NODE_ID}", json=base)
    assert direct_enable.status_code == 409
    assert direct_enable.json()["error"]["code"] == "WARNING_AUTO_NOT_VALIDATED"

    validation = client.put(
        f"/api/warning/auto-settings?node={NODE_ID}",
        json={**base, "enabled": False},
    )
    assert validation.status_code == 200
    enabled = client.put(f"/api/warning/auto-settings?node={NODE_ID}", json=base)
    assert enabled.status_code == 200
    assert enabled.json()["enabled"] is True

    downgrade = {**base, "validationStatus": "pending"}
    assert (
        client.put(
            f"/api/warning/auto-settings?node={NODE_ID}", json=downgrade
        ).status_code
        == 409
    )
    stored = client.get(f"/api/warning/auto-settings?node={NODE_ID}")
    assert stored.json()["enabled"] is True
    assert stored.json()["validationStatus"] == "validated"


def test_devices_default_to_unknown_without_heartbeat(client, session):
    ready_node(session)
    response = client.get(f"/api/warning/devices?node={NODE_ID}")
    assert response.status_code == 200
    assert response.json()["relay"]["health"] == "unknown"


def test_audio_upload_magic_duration_active_category_and_delete_guard(client, session):
    ready_node(session)
    bad = client.post(
        "/api/warning/audio",
        data={"name": "bukan audio", "category": "test"},
        files={"file": ("fake.mp3", b"not-mp3", "audio/mpeg")},
    )
    assert bad.status_code == 422
    assert bad.json()["error"]["code"] == "WARNING_AUDIO_MAGIC_INVALID"

    first = client.post(
        "/api/warning/audio",
        data={"name": "Nada satu", "category": "test"},
        files={"file": ("one.wav", wav_bytes(), "audio/wav")},
    )
    second = client.post(
        "/api/warning/audio",
        data={"name": "Nada dua", "category": "test"},
        files={"file": ("two.wav", wav_bytes(), "audio/wav")},
    )
    assert first.status_code == second.status_code == 201
    first_id = first.json()["id"]
    second_id = second.json()["id"]
    assert (
        client.patch(
            f"/api/warning/audio/{first_id}", json={"active": True}
        ).status_code
        == 200
    )
    activated = client.patch(f"/api/warning/audio/{second_id}", json={"active": True})
    assert activated.status_code == 200
    listing = client.get("/api/warning/audio").json()
    assert sum(item["active"] for item in listing if item["category"] == "test") == 1

    preset = client.put(
        "/api/warning/presets/test-warning",
        json={
            "name": "Preset test",
            "volume": 70,
            "fortMode": "alarm_only",
            "steps": [{"kind": "audio", "audioId": second_id, "durationSec": None}],
        },
    )
    assert preset.status_code == 200
    blocked = client.delete(f"/api/warning/audio/{second_id}")
    assert blocked.status_code == 409
    assert blocked.json()["error"]["code"] == "WARNING_AUDIO_IN_USE"

    stream = client.get(f"/api/warning/audio/{second_id}/stream")
    assert stream.status_code == 200
    assert stream.headers["content-type"].startswith("audio/wav")
