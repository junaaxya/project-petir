from __future__ import annotations

import json
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator, FormatChecker
from jsonschema.exceptions import ValidationError as JsonSchemaValidationError
from petir_contracts import (
    WarningActivationCreate,
    WarningAudioItem,
    WarningAutoSettings,
    WarningCommandStatusCallback,
    WarningDeviceHeartbeat,
    WarningPresetUpdate,
)
from pydantic import ValidationError as PydanticValidationError

SCHEMA = json.loads(
    (Path(__file__).resolve().parents[1] / "schema" / "warning.json").read_text()
)
VALIDATOR = Draft202012Validator(SCHEMA, format_checker=FormatChecker())


def validate_def(name: str, payload: dict) -> None:
    Draft202012Validator(
        {"$ref": f"#/$defs/{name}", "$defs": SCHEMA["$defs"]},
        format_checker=FormatChecker(),
    ).validate(payload)


def test_warning_schema_is_valid():
    Draft202012Validator.check_schema(SCHEMA)


def test_activation_constraints_match_schema_and_pydantic():
    payload = {
        "nodeId": "petir2-nelayan-01",
        "idempotencyKey": "contract-test-idempotency-0001",
        "mode": "both",
        "sirenDurationSec": 10,
        "audioId": "audio-1",
        "volume": 80,
        "reason": "Pengujian terkontrol",
    }
    validate_def("activationCreate", payload)
    assert WarningActivationCreate.model_validate(payload).volume == 80

    for field, value in (("sirenDurationSec", 61), ("volume", 101)):
        invalid = {**payload, field: value}
        with pytest.raises(JsonSchemaValidationError):
            validate_def("activationCreate", invalid)
        with pytest.raises(PydanticValidationError):
            WarningActivationCreate.model_validate(invalid)


def test_speaker_requires_audio_or_preset():
    payload = {
        "nodeId": "petir2-nelayan-01",
        "idempotencyKey": "contract-test-idempotency-0002",
        "mode": "speaker",
        "volume": 50,
        "reason": "Tanpa audio",
    }
    with pytest.raises(JsonSchemaValidationError):
        validate_def("activationCreate", payload)
    with pytest.raises(PydanticValidationError):
        WarningActivationCreate.model_validate(payload)


def test_warning_audio_contract():
    payload = {
        "id": "audio-1",
        "name": "Bahaya petir",
        "category": "danger",
        "fileName": "danger.mp3",
        "format": "mp3",
        "sizeBytes": 1024,
        "durationSec": 12.5,
        "uploadedAt": "2026-12-04T12:00:00Z",
        "active": True,
        "sha256": "a" * 64,
    }
    validate_def("audioItem", payload)
    assert WarningAudioItem.model_validate(payload).category == "danger"


def test_preset_and_auto_settings_contracts():
    preset = {
        "name": "Bahaya petir",
        "volume": 90,
        "fortMode": "alarm_only",
        "steps": [
            {"kind": "fort", "state": "on"},
            {"kind": "audio", "audioId": "audio-1", "durationSec": None},
            {"kind": "fort", "state": "off"},
        ],
    }
    validate_def("presetUpdate", preset)
    assert len(WarningPresetUpdate.model_validate(preset).steps) == 3

    settings = {
        "enabled": False,
        "shadowMode": True,
        "radiusKm": 20,
        "cooldownMin": 10,
        "volume": 80,
        "presetId": None,
        "validationStatus": "pending",
    }
    validate_def("autoSettings", settings)
    assert WarningAutoSettings.model_validate(settings).enabled is False


def test_device_heartbeat_contract_requires_exact_inventory():
    payload = {
        "nodeId": "petir2-nelayan-01",
        "devices": {
            "relay": {"health": "unknown", "detail": "aktuasi terkunci"},
            "fort": {"health": "unknown", "detail": "belum dikonfigurasi"},
            "speaker": {"health": "unknown", "detail": "belum diuji"},
            "soundcard": {"health": "ready", "detail": "USB audio terdeteksi"},
            "as3935": {"health": "ready", "detail": "collector aktif"},
        },
    }
    validate_def("deviceHeartbeat", payload)
    parsed = WarningDeviceHeartbeat.model_validate(payload)
    assert parsed.devices.soundcard.health == "ready"

    missing = {**payload, "devices": {**payload["devices"]}}
    missing["devices"].pop("fort")
    with pytest.raises(JsonSchemaValidationError):
        validate_def("deviceHeartbeat", missing)
    with pytest.raises(PydanticValidationError):
        WarningDeviceHeartbeat.model_validate(missing)


def test_command_callback_contract():
    payload = {
        "callbackEventId": "callback-contract-event-0001",
        "leaseToken": "lease-contract-token-0001",
        "requestId": "request-1",
        "nodeId": "petir2-nelayan-01",
        "status": "acknowledged",
    }
    validate_def("commandStatusCallback", payload)
    assert WarningCommandStatusCallback.model_validate(payload).status == "acknowledged"
