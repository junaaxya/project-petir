from __future__ import annotations

import csv
import io
from collections import defaultdict
from datetime import datetime, timezone
from math import ceil
from typing import Any, Optional
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.db import get_session
from app.models.power import PowerMinuteSummary, PowerSample
from app.models.registry import EdgeNode
from app.query.auth import verify_dashboard_user
from app.query.downsample import parse_range
from app.query.limits import apply_statement_timeout
from app.settings import settings

router = APIRouter(prefix="/api/power", tags=["power"], dependencies=[Depends(verify_dashboard_user)])

_INTERVAL_SECONDS = {"1m": 60, "5m": 300, "15m": 900, "1h": 3600}
_MEASUREMENTS = ("bus_voltage_v", "shunt_voltage_mv", "current_a", "power_w", "energy_wh")


def _iso(value: datetime | None) -> str | None:
    return value.isoformat() if value else None


def _resolve_node_id(session: Session, requested: str | None) -> str | None:
    if requested:
        row = session.get(EdgeNode, requested)
        if row is None or not row.enabled:
            raise HTTPException(status_code=404, detail={"code": "NODE_NOT_FOUND", "message": "registered node was not found"})
        return row.node_id
    return session.execute(
        select(EdgeNode.node_id)
        .where(EdgeNode.enabled.is_(True))
        .order_by(EdgeNode.last_seen_utc.desc().nullslast())
        .limit(1)
    ).scalar_one_or_none()


def _availability(*, ready: bool, overflow: bool, health: str, ts: datetime | None) -> str:
    if overflow or health == "overflow":
        return "overflow"
    if not ready or health == "not_ready":
        return "not_ready"
    if health in {"error", "unavailable"}:
        return "unavailable"
    if ts is None:
        return "unavailable"
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    age = max(0.0, (datetime.now(timezone.utc) - ts).total_seconds())
    if age > settings.power_stale_after_seconds:
        return "stale"
    return "available"


def _sample_dict(row: PowerSample) -> tuple[str, dict[str, Any]]:
    state = _availability(ready=row.conversion_ready, overflow=row.overflow, health=row.sensor_health, ts=row.ts_pi_utc)
    valid_values = state in {"available", "stale"}
    item: dict[str, Any] = {
        "timestamp_utc": _iso(row.ts_pi_utc),
        "bus_voltage_v": row.bus_voltage_v if valid_values else None,
        "shunt_voltage_mv": row.shunt_voltage_mv if valid_values else None,
        "current_a": row.current_a if valid_values else None,
        "power_w": row.power_w if valid_values else None,
        "energy_wh": row.energy_wh if valid_values else None,
        "conversion_ready": row.conversion_ready,
        "overflow": row.overflow,
        "sensor_health": row.sensor_health,
        "calibration_status": row.calibration_status,
    }
    return state, item


def _summary_state(row: PowerMinuteSummary) -> str:
    return _availability(
        ready=row.conversion_ready,
        overflow=row.overflow,
        health=row.sensor_health,
        ts=row.last_sample_ts_utc or row.updated_at_utc,
    )


def _summary_dict(row: PowerMinuteSummary) -> dict[str, Any]:
    state = _summary_state(row)
    valid_values = state in {"available", "stale"}
    item = {
        "bucket": _iso(row.minute_utc),
        "sample_count": row.sample_count,
        "ready_count": row.ready_count,
        "overflow_count": row.overflow_count,
        "invalid_count": row.invalid_count,
        "bus_voltage_avg_v": row.bus_voltage_avg_v if valid_values else None,
        "bus_voltage_min_v": row.bus_voltage_min_v if valid_values else None,
        "bus_voltage_max_v": row.bus_voltage_max_v if valid_values else None,
        "shunt_voltage_avg_mv": row.shunt_voltage_avg_mv if valid_values else None,
        "shunt_voltage_min_mv": row.shunt_voltage_min_mv if valid_values else None,
        "shunt_voltage_max_mv": row.shunt_voltage_max_mv if valid_values else None,
        "current_avg_a": row.current_avg_a if valid_values else None,
        "current_min_a": row.current_min_a if valid_values else None,
        "current_max_a": row.current_max_a if valid_values else None,
        "power_avg_w": row.power_avg_w if valid_values else None,
        "power_min_w": row.power_min_w if valid_values else None,
        "power_max_w": row.power_max_w if valid_values else None,
        "energy_wh_last": row.energy_wh_last if valid_values else None,
        "conversion_ready": row.conversion_ready,
        "overflow": row.overflow,
        "sensor_health": row.sensor_health,
        "calibration_status": row.calibration_status,
        "availability": state,
        "last_sample_ts_utc": _iso(row.last_sample_ts_utc),
        "updated_at_utc": _iso(row.updated_at_utc),
    }
    return item


def _select_summaries(session: Session, node: str | None, start: datetime, end: datetime, limit: int) -> list[PowerMinuteSummary]:
    stmt = (
        select(PowerMinuteSummary)
        .where(PowerMinuteSummary.minute_utc >= start, PowerMinuteSummary.minute_utc < end)
        .order_by(PowerMinuteSummary.minute_utc.asc())
        .limit(limit + 1)
    )
    if node:
        stmt = stmt.where(PowerMinuteSummary.node_id == node)
    rows = list(session.execute(stmt).scalars())
    if len(rows) > limit:
        raise HTTPException(status_code=416, detail={"code": "RANGE_TOO_LARGE", "message": "power result exceeds configured row limit"})
    return rows


def _history_buckets(session: Session, node: str, start: datetime, end: datetime, interval: str) -> list[dict[str, Any]]:
    seconds = _INTERVAL_SECONDS[interval]
    if ceil((end - start).total_seconds() / seconds) > settings.history_max_buckets:
        raise HTTPException(status_code=416, detail={"code": "RANGE_TOO_LARGE", "message": "history range exceeds bucket limit"})
    bucket = "minute_utc" if interval == "1m" else "to_timestamp(floor(extract(epoch from minute_utc) / :seconds) * :seconds)"
    weighted = "GREATEST(COALESCE(ready_count, 0), 1)"
    metric_sql = ", ".join(
        f"(SUM({avg_col} * {weighted}) FILTER (WHERE {avg_col} IS NOT NULL) / "
        f"NULLIF(SUM({weighted}) FILTER (WHERE {avg_col} IS NOT NULL), 0))::double precision AS {avg_col}, "
        f"MIN({min_col}) AS {min_col}, MAX({max_col}) AS {max_col}"
        for avg_col, min_col, max_col in (
            ("bus_voltage_avg_v", "bus_voltage_min_v", "bus_voltage_max_v"),
            ("shunt_voltage_avg_mv", "shunt_voltage_min_mv", "shunt_voltage_max_mv"),
            ("current_avg_a", "current_min_a", "current_max_a"),
            ("power_avg_w", "power_min_w", "power_max_w"),
        )
    )
    statement = text(f"""
        SELECT {bucket} AS minute_utc,
               COUNT(*)::integer AS minute_count,
               SUM(COALESCE(sample_count, 0))::integer AS sample_count,
               SUM(COALESCE(ready_count, 0))::integer AS ready_count,
               SUM(COALESCE(overflow_count, 0))::integer AS overflow_count,
               SUM(COALESCE(invalid_count, 0))::integer AS invalid_count,
               {metric_sql},
               (array_agg(energy_wh_last ORDER BY minute_utc DESC)
                 FILTER (WHERE energy_wh_last IS NOT NULL))[1] AS energy_wh_last,
               SUM(COALESCE(ready_count, 0)) > 0 AS conversion_ready,
               BOOL_OR(overflow) AND SUM(COALESCE(ready_count, 0)) = 0 AS overflow,
               CASE WHEN BOOL_OR(overflow) AND SUM(COALESCE(ready_count, 0)) = 0 THEN 'overflow'
                    WHEN SUM(COALESCE(ready_count, 0)) = 0 THEN 'not_ready'
                    WHEN BOOL_OR(sensor_health = 'error') THEN 'error'
                    ELSE 'ok' END AS sensor_health,
               CASE WHEN COUNT(DISTINCT calibration_status) = 1 THEN MIN(calibration_status)
                    ELSE 'unknown' END AS calibration_status,
               MAX(last_sample_ts_utc) AS last_sample_ts_utc
        FROM power_minute_summary
        WHERE node_id = :node AND minute_utc >= :start AND minute_utc < :end
        GROUP BY 1 ORDER BY 1 ASC LIMIT :limit
    """)
    rows = session.execute(statement, {
        "node": node, "start": start, "end": end, "seconds": seconds,
        "limit": settings.history_max_buckets + 1,
    }).mappings().all()
    if len(rows) > settings.history_max_buckets:
        raise HTTPException(status_code=416, detail={"code": "RANGE_TOO_LARGE", "message": "history range exceeds bucket limit"})
    result: list[dict[str, Any]] = []
    for raw in rows:
        item = dict(raw)
        item["availability"] = _availability(
            ready=item["conversion_ready"], overflow=item["overflow"],
            health=item["sensor_health"], ts=item["last_sample_ts_utc"],
        )
        item["bucket"] = _iso(item.pop("minute_utc"))
        item["last_sample_ts_utc"] = _iso(item["last_sample_ts_utc"])
        result.append(item)
    return result


def _downsample(items: list[dict[str, Any]], interval: str) -> list[dict[str, Any]]:
    if interval == "1m":
        return items
    seconds = _INTERVAL_SECONDS[interval]
    groups: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for item in items:
        stamp = datetime.fromisoformat(item["bucket"])
        epoch = int(stamp.timestamp())
        groups[epoch - epoch % seconds].append(item)
    output: list[dict[str, Any]] = []
    for epoch in sorted(groups):
        rows = groups[epoch]
        valid = [r for r in rows if r["availability"] in {"available", "stale"}]
        def avg(field: str):
            pairs = [(r[field], r["ready_count"] or 1) for r in valid if r[field] is not None]
            return sum(value * weight for value, weight in pairs) / sum(weight for _, weight in pairs) if pairs else None
        def minv(field: str):
            vals = [r[field] for r in valid if r[field] is not None]
            return min(vals) if vals else None
        def maxv(field: str):
            vals = [r[field] for r in valid if r[field] is not None]
            return max(vals) if vals else None
        last = rows[-1]
        state = "available" if valid else last["availability"]
        output.append({
            "bucket": datetime.fromtimestamp(epoch, timezone.utc).isoformat(),
            "sample_count": sum(r["sample_count"] or 0 for r in rows),
            "ready_count": sum(r["ready_count"] or 0 for r in rows),
            "overflow_count": sum(r["overflow_count"] or 0 for r in rows),
            "invalid_count": sum(r["invalid_count"] or 0 for r in rows),
            "bus_voltage_avg_v": avg("bus_voltage_avg_v"), "bus_voltage_min_v": minv("bus_voltage_min_v"), "bus_voltage_max_v": maxv("bus_voltage_max_v"),
            "shunt_voltage_avg_mv": avg("shunt_voltage_avg_mv"), "shunt_voltage_min_mv": minv("shunt_voltage_min_mv"), "shunt_voltage_max_mv": maxv("shunt_voltage_max_mv"),
            "current_avg_a": avg("current_avg_a"), "current_min_a": minv("current_min_a"), "current_max_a": maxv("current_max_a"),
            "power_avg_w": avg("power_avg_w"), "power_min_w": minv("power_min_w"), "power_max_w": maxv("power_max_w"),
            "energy_wh_last": next((r["energy_wh_last"] for r in reversed(valid) if r["energy_wh_last"] is not None), None),
            "conversion_ready": last["conversion_ready"], "overflow": last["overflow"],
            "sensor_health": last["sensor_health"], "calibration_status": last["calibration_status"],
            "availability": state, "last_sample_ts_utc": last["last_sample_ts_utc"], "updated_at_utc": last["updated_at_utc"],
        })
    return output


@router.get("/latest")
def power_latest(node: Optional[str] = Query(default=None), session: Session = Depends(get_session)) -> dict[str, Any]:
    node = _resolve_node_id(session, node)
    if node is None:
        return {"node_id": None, "availability": "unavailable", "sample": None, "freshness": {"last_update_utc": None, "age_seconds": None, "stale_after_seconds": settings.power_stale_after_seconds}}
    stmt = select(PowerSample).order_by(PowerSample.ts_pi_utc.desc()).limit(1)
    stmt = stmt.where(PowerSample.node_id == node)
    row = session.execute(stmt).scalars().first()
    if row is None:
        return {"node_id": node, "availability": "unavailable", "sample": None, "freshness": {"last_update_utc": None, "age_seconds": None, "stale_after_seconds": settings.power_stale_after_seconds}}
    state, sample = _sample_dict(row)
    ts = row.ts_pi_utc
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    age = max(0.0, (datetime.now(timezone.utc) - ts).total_seconds())
    return {"node_id": row.node_id, "availability": state, "sample": sample, "freshness": {"last_update_utc": _iso(row.ts_pi_utc), "age_seconds": age, "stale_after_seconds": settings.power_stale_after_seconds}}


@router.get("/history")
def power_history(
    from_: Optional[str] = Query(default=None, alias="from"), to: Optional[str] = Query(default=None),
    interval: str = Query(default="1m"), node: Optional[str] = Query(default=None),
    session: Session = Depends(get_session),
) -> dict[str, Any]:
    if interval == "raw":
        raise HTTPException(status_code=400, detail={"code": "BAD_PARAM", "message": "power history supports 1m, 5m, 15m, or 1h"})
    start, end = parse_range(from_, to, interval)
    node = _resolve_node_id(session, node)
    apply_statement_timeout(session, settings.query_statement_timeout_ms)
    series = [] if node is None else _history_buckets(session, node, start, end, interval)
    return {"node_id": node, "interval": interval, "from_utc": _iso(start), "to_utc": _iso(end), "series": series, "meta": {"count": len(series), "downsampled": interval != "1m"}}


@router.get("/summary")
def power_summary(
    from_: Optional[str] = Query(default=None, alias="from"), to: Optional[str] = Query(default=None),
    node: Optional[str] = Query(default=None), session: Session = Depends(get_session),
) -> dict[str, Any]:
    start, end = parse_range(from_, to, "1m")
    apply_statement_timeout(session, settings.query_statement_timeout_ms)
    node = _resolve_node_id(session, node)
    summary_interval = next((
        name for name, seconds in _INTERVAL_SECONDS.items()
        if ceil((end - start).total_seconds() / seconds) <= settings.history_max_buckets
    ), None)
    if summary_interval is None:
        raise HTTPException(status_code=416, detail={"code": "RANGE_TOO_LARGE", "message": "summary range exceeds configured limit"})
    items = [] if node is None else _history_buckets(session, node, start, end, summary_interval)
    valid = [item for item in items if item["availability"] in {"available", "stale"}]
    def metric(avg_field: str, min_field: str, max_field: str) -> dict[str, float | None]:
        averages = [(x[avg_field], x["ready_count"] or 1) for x in valid if x[avg_field] is not None]
        minima = [x[min_field] for x in valid if x[min_field] is not None]
        maxima = [x[max_field] for x in valid if x[max_field] is not None]
        weighted_avg = sum(value * weight for value, weight in averages) / sum(weight for _, weight in averages) if averages else None
        return {"min": min(minima) if minima else None, "max": max(maxima) if maxima else None, "avg": weighted_avg}
    first_energy = next((x["energy_wh_last"] for x in valid if x["energy_wh_last"] is not None), None)
    last_energy = next((x["energy_wh_last"] for x in reversed(valid) if x["energy_wh_last"] is not None), None)
    consumed = last_energy - first_energy if first_energy is not None and last_energy is not None and last_energy >= first_energy else None
    return {
        "node_id": node, "from_utc": _iso(start), "to_utc": _iso(end),
        "valid_minutes": sum(item["minute_count"] for item in valid),
        "total_minutes": sum(item["minute_count"] for item in items),
        "metrics": {
            "bus_voltage_v": metric("bus_voltage_avg_v", "bus_voltage_min_v", "bus_voltage_max_v"),
            "shunt_voltage_mv": metric("shunt_voltage_avg_mv", "shunt_voltage_min_mv", "shunt_voltage_max_mv"),
            "current_a": metric("current_avg_a", "current_min_a", "current_max_a"),
            "power_w": metric("power_avg_w", "power_min_w", "power_max_w"),
        },
        "energy_wh": {"first": first_energy, "last": last_energy, "consumed": consumed},
    }


def _fixed(value: float | None, digits: int) -> str:
    return "" if value is None else f"{value:.{digits}f}"


@router.get("/export", response_class=StreamingResponse)
def power_export(
    from_: Optional[str] = Query(default=None, alias="from"), to: Optional[str] = Query(default=None),
    interval: str = Query(default="1m"),
    node: Optional[str] = Query(default=None), session: Session = Depends(get_session),
) -> StreamingResponse:
    if interval not in _INTERVAL_SECONDS:
        raise HTTPException(status_code=400, detail={"code": "BAD_PARAM", "message": "power export supports 1m, 5m, 15m, or 1h"})
    start, end = parse_range(from_, to, interval)
    apply_statement_timeout(session, settings.export_statement_timeout_ms)
    node = _resolve_node_id(session, node)
    items = [] if node is None else _history_buckets(session, node, start, end, interval)
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow([
        "waktu_wib", "tegangan_rata_rata_v", "arus_rata_rata_a", "daya_rata_rata_w",
        "energi_terakhir_wh", "sample_count", "ready_count", "overflow_count",
        "invalid_count", "availability", "sensor_health", "calibration_status",
    ])
    wib = ZoneInfo("Asia/Jakarta")
    for item in items:
        bucket = datetime.fromisoformat(item["bucket"]).astimezone(wib).isoformat()
        writer.writerow([
            bucket,
            _fixed(item["bus_voltage_avg_v"], 2),
            _fixed(item["current_avg_a"], 3),
            _fixed(item["power_avg_w"], 2),
            _fixed(item["energy_wh_last"], 2),
            item["sample_count"], item["ready_count"], item["overflow_count"], item["invalid_count"],
            item["availability"], item["sensor_health"], item["calibration_status"],
        ])
    filename = f"power-{start.date().isoformat()}-{end.date().isoformat()}.csv"
    return StreamingResponse(
        iter(["\ufeff" + output.getvalue()]),
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )
