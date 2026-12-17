from __future__ import annotations

import pytest

from sync_worker.config import load_config


_REQUIRED = {
    "SERVER_URL": "https://petir.invalid",
    "NODE_ID": "rpi-test",
    "NODE_TOKEN": "secret",
    "EDGE_DB_PATH": ":memory:",
}


def test_strict_first_sync_defaults_off():
    assert load_config(_REQUIRED).strict_first_sync is False


def test_sync_run_deadline_defaults_and_accepts_override():
    assert load_config(_REQUIRED).sync_run_deadline_s == 45.0
    assert load_config({**_REQUIRED, "SYNC_RUN_DEADLINE_S": "60"}).sync_run_deadline_s == 60.0
    assert load_config({**_REQUIRED, "SYNC_RUN_DEADLINE_S": "240"}).sync_run_deadline_s == 240.0


@pytest.mark.parametrize("value", ["0", "-1", "nan", "inf", "-inf", "240.1", "300"])
def test_sync_run_deadline_rejects_unsafe_values(value):
    with pytest.raises(ValueError, match="sync_run_deadline_s"):
        load_config({**_REQUIRED, "SYNC_RUN_DEADLINE_S": value})


def test_power_sync_defaults_off_and_accepts_explicit_true():
    assert load_config(_REQUIRED).power_sync_enabled is False
    assert load_config({**_REQUIRED, "POWER_SYNC_ENABLED": "true"}).power_sync_enabled


def test_power_sync_rejects_invalid_boolean():
    with pytest.raises(RuntimeError, match="POWER_SYNC_ENABLED"):
        load_config({**_REQUIRED, "POWER_SYNC_ENABLED": "sometimes"})


@pytest.mark.parametrize("value", ["1", "true", "TRUE", "yes", "on"])
def test_strict_first_sync_accepts_true_values(value):
    assert load_config({**_REQUIRED, "STRICT_FIRST_SYNC": value}).strict_first_sync


def test_strict_first_sync_rejects_invalid_boolean():
    with pytest.raises(RuntimeError, match="STRICT_FIRST_SYNC"):
        load_config({**_REQUIRED, "STRICT_FIRST_SYNC": "sometimes"})