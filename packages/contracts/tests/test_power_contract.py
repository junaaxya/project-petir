from datetime import datetime, timezone
import json
from pathlib import Path

from jsonschema import Draft202012Validator

from petir_contracts import (
    CONTRACT_VERSION,
    CursorStrategy,
    PowerSampleRow,
    PowerMinuteSummaryRow,
    PowerSensorHealth,
    CalibrationStatus,
    TABLE_STRATEGY,
    TableName,
)


def test_phase8g_contract_is_additive_minor_release():
    assert CONTRACT_VERSION == "2.4.0"
    assert TABLE_STRATEGY[TableName.power_samples] is CursorStrategy.append
    assert TABLE_STRATEGY[TableName.power_minute_summary] is CursorStrategy.summary


def test_power_sample_keeps_valid_zero_measurements():
    row = PowerSampleRow(
        edge_id=1,
        ts_pi_utc="2026-11-28T09:00:00Z",
        bus_voltage_v=5.0,
        shunt_voltage_mv=0.0,
        current_a=0.0,
        power_w=0.0,
        energy_wh=0.0,
        conversion_ready=True,
        overflow=False,
        sensor_health="ok",
        calibration_status="nominal_unvalidated",
        created_at_utc="2026-11-28T09:00:00Z",
    )
    assert row.current_a == 0.0
    assert row.sensor_health is PowerSensorHealth.ok
    assert row.calibration_status is CalibrationStatus.nominal_unvalidated


def test_power_summary_accepts_nullable_invalid_measurements():
    row = PowerMinuteSummaryRow(
        change_seq=1,
        minute_utc="2026-11-28T09:00:00Z",
        source="sen0291",
        device="0x45",
        sample_count=1,
        ready_count=0,
        overflow_count=1,
        conversion_ready=False,
        overflow=True,
        sensor_health="overflow",
        calibration_status="nominal_unvalidated",
        updated_at_utc="2026-11-28T09:00:30Z",
    )
    assert row.power_avg_w is None
    assert row.sensor_health is PowerSensorHealth.overflow


def test_power_json_schemas_match_python_energy_and_extra_field_rules():
    rows_dir = Path(__file__).parents[1] / "schema" / "rows"
    sample_schema = json.loads((rows_dir / "power_samples.json").read_text())
    summary_schema = json.loads((rows_dir / "power_minute_summary.json").read_text())
    sample = {
        "edge_id": 1, "ts_pi_utc": "2026-11-28T09:00:00Z", "energy_wh": -0.1,
        "conversion_ready": True, "overflow": False, "sensor_health": "ok",
        "calibration_status": "nominal_unvalidated", "created_at_utc": "2026-11-28T09:00:00Z",
    }
    assert list(Draft202012Validator(sample_schema).iter_errors(sample))
    sample["energy_wh"] = 0
    sample["raw_json"] = {}
    assert list(Draft202012Validator(sample_schema).iter_errors(sample))
    summary = {
        "change_seq": 1, "minute_utc": "2026-11-28T09:00:00Z", "source": "sen0291",
        "device": "0x45", "energy_wh_last": -0.1, "conversion_ready": True,
        "overflow": False, "sensor_health": "ok", "calibration_status": "nominal_unvalidated",
        "updated_at_utc": "2026-11-28T09:01:00Z",
    }
    assert list(Draft202012Validator(summary_schema).iter_errors(summary))
