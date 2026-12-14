from __future__ import annotations

from datetime import datetime, timedelta, timezone

from tests.conftest import NODE_ID, auth_headers, new_db_epoch, new_run_id


def _sample_envelope(*, run_id: str, edge_id: int = 1, health: str = "ok", ready: bool = True, overflow: bool = False):
    valid = ready and not overflow and health == "ok"
    return {
        "contract_version": "2.3.0",
        "node_id": NODE_ID,
        "db_epoch": new_db_epoch(),
        "run_id": run_id,
        "table": "power_samples",
        "cursor": {"strategy": "append", "last_edge_id": edge_id - 1},
        "rows": [{
            "edge_id": edge_id,
            "ts_pi_utc": "2026-11-28T09:00:00Z",
            "source": "sen0291",
            "device": "i2c-1:0x45",
            "sensor": "SEN0291",
            "bus_voltage_v": 5.1 if valid else None,
            "shunt_voltage_mv": 0.0 if valid else None,
            "current_a": 0.0 if valid else None,
            "power_w": 0.0 if valid else None,
            "energy_wh": 0.0 if valid else None,
            "conversion_ready": ready,
            "overflow": overflow,
            "sensor_health": health,
            "calibration_status": "nominal_unvalidated",
            "created_at_utc": "2026-11-28T09:00:00Z",
        }],
    }


def test_contract_22_old_edge_still_ingests(client):
    payload = {
        "contract_version": "2.2.0", "node_id": NODE_ID,
        "db_epoch": new_db_epoch(), "run_id": new_run_id(),
        "table": "system_events", "cursor": {"strategy": "append", "last_edge_id": 0},
        "rows": [{"edge_id": 1, "ts_pi_utc": "2026-11-28T09:00:00Z", "level": "info", "created_at_utc": "2026-11-28T09:00:00Z"}],
    }
    response = client.post("/api/ingest/sync-batch", json=payload, headers=auth_headers())
    assert response.status_code == 200
    assert response.json()["server_contract_version"] == "2.5.0"


def test_power_append_ingest_is_idempotent(client, session):
    from sqlalchemy import func, select
    from app.models.power import PowerSample

    epoch = new_db_epoch()
    first = _sample_envelope(run_id=new_run_id())
    first["db_epoch"] = epoch
    second = _sample_envelope(run_id=new_run_id())
    second["db_epoch"] = epoch
    assert client.post("/api/ingest/sync-batch", json=first, headers=auth_headers()).status_code == 200
    assert client.post("/api/ingest/sync-batch", json=second, headers=auth_headers()).status_code == 200
    assert session.execute(select(func.count()).select_from(PowerSample)).scalar_one() == 1


def _summary_envelope(*, run_id: str, db_epoch: str, change_seq: int, power_w: float):
    return {
        "contract_version": "2.3.0",
        "node_id": NODE_ID,
        "db_epoch": db_epoch,
        "run_id": run_id,
        "table": "power_minute_summary",
        "cursor": {"strategy": "summary", "last_change_seq": max(0, change_seq - 1)},
        "rows": [{
            "change_seq": change_seq,
            "minute_utc": "2026-11-28T09:00:00Z",
            "source": "sen0291",
            "device": "i2c-1:0x45",
            "sample_count": 6,
            "ready_count": 6,
            "overflow_count": 0,
            "invalid_count": 0,
            "bus_voltage_avg_v": 5.0,
            "current_avg_a": power_w / 5,
            "power_avg_w": power_w,
            "energy_wh_last": power_w / 60,
            "conversion_ready": True,
            "overflow": False,
            "sensor_health": "ok",
            "calibration_status": "nominal_unvalidated",
            "last_sample_ts_utc": "2026-11-28T09:00:59Z",
            "updated_at_utc": "2026-11-28T09:01:00Z",
        }],
    }


def test_power_summary_upsert_accepts_only_newer_change_seq(client, session):
    from app.models.power import PowerMinuteSummary

    epoch = new_db_epoch()
    for seq, watts in ((2, 2.0), (1, 1.0), (3, 3.0)):
        response = client.post(
            "/api/ingest/sync-batch",
            json=_summary_envelope(run_id=new_run_id(), db_epoch=epoch, change_seq=seq, power_w=watts),
            headers=auth_headers(),
        )
        assert response.status_code == 200
    row = session.query(PowerMinuteSummary).one()
    assert row.change_seq == 3
    assert row.power_avg_w == 3.0


def test_power_latest_distinguishes_zero_not_ready_overflow_and_stale(client, session, monkeypatch):
    from app.models.power import PowerSample
    from app.models.registry import SyncRun
    from app.settings import settings
    import uuid

    now = datetime.now(timezone.utc)
    run_id = uuid.uuid4()
    session.add(SyncRun(run_id=run_id, node_id=NODE_ID, status="accepted"))
    session.flush()
    session.add(PowerSample(
        node_id=NODE_ID, db_epoch=uuid.uuid4(), ingest_run_id=run_id,
        edge_id=10, ts_pi_utc=now, source="sen0291", device="i2c-1:0x45", sensor="SEN0291",
        bus_voltage_v=5.0, shunt_voltage_mv=0.0, current_a=0.0, power_w=0.0, energy_wh=0.0,
        conversion_ready=True, overflow=False, sensor_health="ok",
        calibration_status="nominal_unvalidated", created_at_utc=now,
    ))
    session.commit()
    body = client.get("/api/power/latest").json()
    assert body["availability"] == "available"
    assert body["sample"]["current_a"] == 0.0
    assert body["sample"]["power_w"] == 0.0
    assert body["sample"]["calibration_status"] == "nominal_unvalidated"

    row = session.query(PowerSample).one()
    row.conversion_ready = False
    row.sensor_health = "not_ready"
    row.current_a = 123.0
    row.power_w = 456.0
    session.commit()
    body = client.get("/api/power/latest").json()
    assert body["availability"] == "not_ready"
    assert body["sample"]["current_a"] is None
    assert body["sample"]["power_w"] is None

    row.conversion_ready = True
    row.overflow = True
    row.sensor_health = "overflow"
    session.commit()
    body = client.get("/api/power/latest").json()
    assert body["availability"] == "overflow"
    assert body["sample"]["bus_voltage_v"] is None

    row.overflow = False
    row.sensor_health = "ok"
    row.ts_pi_utc = now - timedelta(minutes=10)
    row.current_a = 0.2
    row.power_w = 1.0
    session.commit()
    monkeypatch.setattr(settings, "power_stale_after_seconds", 120)
    body = client.get("/api/power/latest").json()
    assert body["availability"] == "stale"
    assert body["sample"]["power_w"] == 1.0


def test_power_read_endpoints_reject_unknown_or_traversal_node(client):
    for node in ("missing-node", "../../etc"):
        for endpoint in ("latest", "history", "summary", "export"):
            response = client.get(
                f"/api/power/{endpoint}",
                params={"node": node, "from": "2026-11-28T00:00:00Z", "to": "2026-11-29T00:00:00Z"},
            )
            assert response.status_code == 404
            assert response.json()["error"]["code"] == "NODE_NOT_FOUND"


def test_power_history_summary_export_are_real_and_bounded(client, session):
    from app.models.power import PowerMinuteSummary
    from app.models.registry import SyncRun
    import uuid

    base = datetime(2026, 11, 28, 9, 0, tzinfo=timezone.utc)
    run_id = uuid.uuid4()
    epoch = uuid.uuid4()
    session.add(SyncRun(run_id=run_id, node_id=NODE_ID, status="accepted"))
    session.flush()
    for i, watts in enumerate((1.0, 2.0, 3.0), start=1):
        session.add(PowerMinuteSummary(
            node_id=NODE_ID, db_epoch=epoch, ingest_run_id=run_id, change_seq=i,
            minute_utc=base + timedelta(minutes=i), source="sen0291", device="i2c-1:0x45",
            sample_count=i, ready_count=i, overflow_count=0, invalid_count=0,
            bus_voltage_avg_v=5.0, bus_voltage_min_v=4.9, bus_voltage_max_v=5.1,
            current_avg_a=watts / 5, current_min_a=0.1, current_max_a=0.7,
            power_avg_w=watts, power_min_w=watts - 0.2, power_max_w=watts + 0.2,
            energy_wh_last=0.1 * i, conversion_ready=True, overflow=False,
            sensor_health="ok", calibration_status="nominal_unvalidated",
            last_sample_ts_utc=base + timedelta(minutes=i, seconds=50),
            updated_at_utc=base + timedelta(minutes=i, seconds=50),
        ))
    session.commit()
    params={"from": base.isoformat(), "to": (base + timedelta(hours=1)).isoformat(), "interval": "1m"}
    history=client.get("/api/power/history", params=params)
    assert history.status_code == 200
    assert len(history.json()["series"]) == 3
    summary=client.get("/api/power/summary", params={"from": params["from"], "to": params["to"]})
    assert summary.status_code == 200
    power_stats = summary.json()["metrics"]["power_w"]
    assert power_stats["min"] == 0.8
    assert power_stats["max"] == 3.2
    assert abs(power_stats["avg"] - (14 / 6)) < 1e-12
    energy = summary.json()["energy_wh"]
    assert abs(energy["first"] - 0.1) < 1e-12
    assert abs(energy["last"] - 0.3) < 1e-12
    assert abs(energy["consumed"] - 0.2) < 1e-12
    exported=client.get("/api/power/export", params={"from": params["from"], "to": params["to"]})
    assert exported.status_code == 200
    assert exported.headers["content-type"].startswith("text/csv")
    assert exported.headers["content-disposition"].startswith("attachment;")
    lines = exported.text.lstrip("\ufeff").splitlines()
    assert len(lines) == 4
    assert lines[0].startswith("waktu_wib,tegangan_rata_rata_v")
    assert "+07:00,5.00,0.200,1.00,0.10" in lines[1]
    assert "nominal_unvalidated" in lines[1]

    annual = {"from": "2025-11-28T00:00:00Z", "to": "2026-11-29T00:00:00Z", "interval": "1h"}
    annual_history = client.get("/api/power/history", params=annual)
    assert annual_history.status_code == 200
    assert len(annual_history.json()["series"]) == 1
    annual_summary = client.get("/api/power/summary", params={"from": annual["from"], "to": annual["to"]})
    assert annual_summary.status_code == 200
    assert annual_summary.json()["total_minutes"] == 3
    annual_export = client.get("/api/power/export", params=annual)
    assert annual_export.status_code == 200

    excessive = client.get("/api/power/history", params={**annual, "interval": "1m"})
    assert excessive.status_code == 416
