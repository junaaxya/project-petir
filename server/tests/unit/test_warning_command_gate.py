from __future__ import annotations

from typing import Any, cast

import pytest
from fastapi import HTTPException
from petir_contracts import (
    WarningActivationCreate,
    WarningAutoSettings,
    WarningCommandStatusCallback,
)

from app.services.warning import (
    apply_command_status,
    create_activation,
    pending_commands,
    put_auto_settings,
    stop_activation,
)


class _UnexpectedDatabaseAccess:
    def __getattr__(self, name: str):
        raise AssertionError(f"database must not be touched while warning commands are disabled: {name}")


def _assert_disabled(exc: pytest.ExceptionInfo[HTTPException]) -> None:
    assert exc.value.status_code == 503
    assert exc.value.detail["code"] == "WARNING_COMMANDS_DISABLED"


def test_create_activation_fails_closed_before_database_access(monkeypatch):
    monkeypatch.setattr("app.settings.settings.warning_commands_enabled", False, raising=False)
    body = WarningActivationCreate(
        nodeId="petir2-nelayan-01",
        idempotencyKey="gate-test-idempotency-0001",
        mode="siren",
        sirenDurationSec=5,
        volume=50,
        reason="must remain blocked",
    )

    with pytest.raises(HTTPException) as exc:
        create_activation(_UnexpectedDatabaseAccess(), body, requested_by="admin")
    _assert_disabled(exc)


def test_stop_and_pending_fail_closed_before_database_access(monkeypatch):
    monkeypatch.setattr("app.settings.settings.warning_commands_enabled", False, raising=False)

    with pytest.raises(HTTPException) as exc:
        stop_activation(
            _UnexpectedDatabaseAccess(),
            "00000000-0000-0000-0000-000000000001",
            requested_by="admin",
        )
    _assert_disabled(exc)
    assert pending_commands(_UnexpectedDatabaseAccess(), "petir2-nelayan-01", 5) == []


def test_status_callback_fails_closed_before_database_access(monkeypatch):
    monkeypatch.setattr("app.settings.settings.warning_commands_enabled", False, raising=False)
    node = type("Node", (), {"node_id": "petir2-nelayan-01"})()
    body = WarningCommandStatusCallback(
        callbackEventId="callback-event-gate-0001",
        leaseToken="lease-token-gate-0001",
        requestId="00000000-0000-0000-0000-000000000001",
        nodeId="petir2-nelayan-01",
        status="acknowledged",
    )

    with pytest.raises(HTTPException) as exc:
        apply_command_status(
            _UnexpectedDatabaseAccess(), authenticated_node=node, body=body
        )
    _assert_disabled(exc)


@pytest.mark.parametrize(
    ("enabled", "shadow_mode"),
    [(True, True), (False, False), (True, False)],
)
def test_live_auto_settings_fail_closed_before_database_access(
    monkeypatch, enabled: bool, shadow_mode: bool
):
    monkeypatch.setattr(
        "app.settings.settings.warning_commands_enabled", False, raising=False
    )
    body = WarningAutoSettings(
        enabled=enabled,
        shadowMode=shadow_mode,
        radiusKm=20,
        cooldownMin=10,
        volume=80,
        presetId=None,
        validationStatus="validated",
    )

    with pytest.raises(HTTPException) as exc:
        put_auto_settings(
            cast(Any, _UnexpectedDatabaseAccess()), "petir2-nelayan-01", body
        )
    _assert_disabled(exc)
