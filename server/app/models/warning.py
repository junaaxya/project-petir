from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import (
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base


class WarningAudio(Base):
    __tablename__ = "warning_audio"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(Text, nullable=False)
    file_name: Mapped[str] = mapped_column(Text, nullable=False)
    storage_name: Mapped[str] = mapped_column(Text, nullable=False, unique=True)
    format: Mapped[str] = mapped_column(Text, nullable=False)
    size_bytes: Mapped[int] = mapped_column(BigInteger, nullable=False)
    duration_sec: Mapped[float] = mapped_column(Float, nullable=False)
    uploaded_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    sha256: Mapped[str] = mapped_column(Text, nullable=False)

    __table_args__ = (
        CheckConstraint(
            "category IN ('opening','danger','test','closing','announcement')",
            name="warning_audio_category",
        ),
        CheckConstraint("format IN ('wav','mp3')", name="warning_audio_format"),
        CheckConstraint(
            "size_bytes > 0 AND size_bytes <= 10485760", name="warning_audio_size"
        ),
        CheckConstraint(
            "duration_sec > 0 AND duration_sec <= 180", name="warning_audio_duration"
        ),
        Index(
            "uq_warning_audio_one_active_category",
            "category",
            unique=True,
            postgresql_where=text("active"),
        ),
    )


class WarningPreset(Base):
    __tablename__ = "warning_presets"

    id: Mapped[str] = mapped_column(Text, primary_key=True)
    name: Mapped[str] = mapped_column(Text, nullable=False)
    volume: Mapped[int] = mapped_column(Integer, nullable=False)
    fort_mode: Mapped[str] = mapped_column(Text, nullable=False)
    steps_json: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    active: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint("volume >= 0 AND volume <= 100", name="warning_preset_volume"),
        CheckConstraint(
            "fort_mode IN ('whole_sequence','alarm_only','off')",
            name="warning_preset_fort_mode",
        ),
    )


class WarningActivation(Base):
    __tablename__ = "warning_activations"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True)
    node_id: Mapped[str] = mapped_column(
        Text, ForeignKey("edge_nodes.node_id"), nullable=False
    )
    mode: Mapped[str] = mapped_column(Text, nullable=False)
    source: Mapped[str] = mapped_column(Text, nullable=False)
    siren_duration_sec: Mapped[int | None] = mapped_column(Integer, nullable=True)
    audio_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("warning_audio.id"), nullable=True
    )
    preset_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("warning_presets.id"), nullable=True
    )
    volume: Mapped[int] = mapped_column(Integer, nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    trigger_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    result: Mapped[str] = mapped_column(Text, nullable=False)
    requested_by: Mapped[str] = mapped_column(Text, nullable=False)
    requested_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )
    cooldown_until: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(Text, nullable=False)
    claim_token: Mapped[str | None] = mapped_column(Text, nullable=True)
    claim_expires_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    stop_requested_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    command_payload_json: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    stop_command_payload_json: Mapped[dict[str, Any] | None] = mapped_column(
        JSONB, nullable=True
    )

    __table_args__ = (
        CheckConstraint(
            "mode IN ('siren','speaker','both')", name="warning_activation_mode"
        ),
        CheckConstraint(
            "source IN ('manual','automatic','shadow')",
            name="warning_activation_source",
        ),
        CheckConstraint(
            "result IN ('queued','acknowledged','executing','success','failed','stopped','dry_run')",
            name="warning_activation_result",
        ),
        CheckConstraint(
            "volume >= 0 AND volume <= 100", name="warning_activation_volume"
        ),
        CheckConstraint(
            "siren_duration_sec IS NULL OR (siren_duration_sec >= 1 AND siren_duration_sec <= 60)",
            name="warning_activation_duration",
        ),
        UniqueConstraint(
            "node_id", "requested_by", "idempotency_key",
            name="uq_warning_activation_idempotency",
        ),
        Index(
            "ix_warning_activations_node_requested_at",
            "node_id",
            text("requested_at DESC"),
        ),
        Index(
            "ix_warning_activations_result_requested_at",
            "result",
            text("requested_at DESC"),
        ),
    )


class WarningActivationTimeline(Base):
    __tablename__ = "warning_activation_timeline"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    activation_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True),
        ForeignKey("warning_activations.id", ondelete="CASCADE"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(Text, nullable=False)
    message: Mapped[str | None] = mapped_column(Text, nullable=True)
    details_json: Mapped[dict[str, Any] | None] = mapped_column(JSONB, nullable=True)
    reported_by: Mapped[str | None] = mapped_column(Text, nullable=True)
    reported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )
    callback_event_id: Mapped[str | None] = mapped_column(Text, nullable=True)

    __table_args__ = (
        UniqueConstraint(
            "activation_id",
            "status",
            "reported_at",
            name="uq_warning_activation_timeline_status_time",
        ),
        Index(
            "uq_warning_activation_timeline_callback_event",
            "callback_event_id",
            unique=True,
            postgresql_where=text("callback_event_id IS NOT NULL"),
        ),
        Index(
            "ix_warning_activation_timeline_activation_reported_at",
            "activation_id",
            text("reported_at DESC"),
        ),
    )


class WarningDeviceStatus(Base):
    __tablename__ = "warning_device_status"

    node_id: Mapped[str] = mapped_column(
        Text, ForeignKey("edge_nodes.node_id"), primary_key=True
    )
    device: Mapped[str] = mapped_column(Text, primary_key=True)
    health: Mapped[str] = mapped_column(Text, nullable=False)
    detail: Mapped[str | None] = mapped_column(Text, nullable=True)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "device IN ('relay','fort','speaker','soundcard','as3935')",
            name="warning_device_name",
        ),
        CheckConstraint(
            "health IN ('ready','active','fault','unknown')",
            name="warning_device_health",
        ),
    )


class WarningAutoSetting(Base):
    __tablename__ = "warning_auto_settings"

    node_id: Mapped[str] = mapped_column(
        Text, ForeignKey("edge_nodes.node_id"), primary_key=True
    )
    enabled: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("false")
    )
    shadow_mode: Mapped[bool] = mapped_column(
        Boolean, nullable=False, server_default=text("true")
    )
    radius_km: Mapped[float] = mapped_column(
        Float, nullable=False, server_default=text("20")
    )
    cooldown_min: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("10")
    )
    volume: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("80")
    )
    preset_id: Mapped[str | None] = mapped_column(
        Text, ForeignKey("warning_presets.id"), nullable=True
    )
    validation_status: Mapped[str] = mapped_column(
        Text, nullable=False, server_default=text("'pending'")
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, server_default=text("now()")
    )

    __table_args__ = (
        CheckConstraint(
            "radius_km > 0 AND radius_km <= 100", name="warning_auto_radius"
        ),
        CheckConstraint(
            "cooldown_min >= 1 AND cooldown_min <= 1440", name="warning_auto_cooldown"
        ),
        CheckConstraint("volume >= 0 AND volume <= 100", name="warning_auto_volume"),
        CheckConstraint(
            "validation_status IN ('pending','validated','rejected')",
            name="warning_auto_validation",
        ),
    )
