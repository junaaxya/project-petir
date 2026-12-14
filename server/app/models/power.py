from __future__ import annotations

import uuid
from datetime import datetime
from typing import Optional

from sqlalchemy import BigInteger, Boolean, DateTime, Double, ForeignKey, Index, Integer, Text, UniqueConstraint, text
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class PowerSample(Base):
    __tablename__ = "power_samples"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    node_id: Mapped[str] = mapped_column(Text, ForeignKey("edge_nodes.node_id"), nullable=False)
    db_epoch: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    synced_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    ingest_run_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("sync_runs.run_id"), nullable=True)
    edge_id: Mapped[int] = mapped_column(BigInteger, nullable=False)
    ts_pi_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    device: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    sensor: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    bus_voltage_v: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    shunt_voltage_mv: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    current_a: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    power_w: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    energy_wh: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    conversion_ready: Mapped[bool] = mapped_column(Boolean, nullable=False)
    overflow: Mapped[bool] = mapped_column(Boolean, nullable=False)
    sensor_health: Mapped[str] = mapped_column(Text, nullable=False)
    calibration_status: Mapped[str] = mapped_column(Text, nullable=False)
    created_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        UniqueConstraint("node_id", "db_epoch", "edge_id", name="uq_power_samples_node_id_db_epoch_edge_id"),
        Index("ix_power_samples_node_id_ts_pi_utc", "node_id", text("ts_pi_utc DESC")),
        Index("ix_power_samples_ts_pi_utc", text("ts_pi_utc DESC")),
    )


class PowerMinuteSummary(Base):
    __tablename__ = "power_minute_summary"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    node_id: Mapped[str] = mapped_column(Text, ForeignKey("edge_nodes.node_id"), nullable=False)
    db_epoch: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    synced_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, server_default=text("now()"))
    ingest_run_id: Mapped[Optional[uuid.UUID]] = mapped_column(UUID(as_uuid=True), ForeignKey("sync_runs.run_id"), nullable=True)
    change_seq: Mapped[int] = mapped_column(BigInteger, nullable=False)
    minute_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    device: Mapped[str] = mapped_column(Text, nullable=False)
    sample_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    ready_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    overflow_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    invalid_count: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    bus_voltage_avg_v: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    bus_voltage_min_v: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    bus_voltage_max_v: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    shunt_voltage_avg_mv: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    shunt_voltage_min_mv: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    shunt_voltage_max_mv: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    current_avg_a: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    current_min_a: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    current_max_a: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    power_avg_w: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    power_min_w: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    power_max_w: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    energy_wh_last: Mapped[Optional[float]] = mapped_column(Double, nullable=True)
    conversion_ready: Mapped[bool] = mapped_column(Boolean, nullable=False)
    overflow: Mapped[bool] = mapped_column(Boolean, nullable=False)
    sensor_health: Mapped[str] = mapped_column(Text, nullable=False)
    calibration_status: Mapped[str] = mapped_column(Text, nullable=False)
    last_sample_ts_utc: Mapped[Optional[datetime]] = mapped_column(DateTime(timezone=True), nullable=True)
    updated_at_utc: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    __table_args__ = (
        UniqueConstraint("node_id", "minute_utc", "source", "device", name="uq_power_minute_summary_node_id_minute_utc_source_device"),
        Index("ix_power_minute_summary_node_id_minute_utc", "node_id", text("minute_utc DESC")),
        Index("ix_power_minute_summary_minute_utc", text("minute_utc DESC")),
    )
