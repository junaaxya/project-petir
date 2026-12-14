"""add contract-first warning system persistence

Revision ID: 0009
Revises: 0008
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "warning_audio",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("category", sa.Text(), nullable=False),
        sa.Column("file_name", sa.Text(), nullable=False),
        sa.Column("storage_name", sa.Text(), nullable=False, unique=True),
        sa.Column("format", sa.Text(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("duration_sec", sa.Float(), nullable=False),
        sa.Column(
            "uploaded_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "active", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column("sha256", sa.Text(), nullable=False),
        sa.CheckConstraint(
            "category IN ('opening','danger','test','closing','announcement')",
            name="ck_warning_audio_warning_audio_category",
        ),
        sa.CheckConstraint(
            "format IN ('wav','mp3')", name="ck_warning_audio_warning_audio_format"
        ),
        sa.CheckConstraint(
            "size_bytes > 0 AND size_bytes <= 10485760",
            name="ck_warning_audio_warning_audio_size",
        ),
        sa.CheckConstraint(
            "duration_sec > 0 AND duration_sec <= 180",
            name="ck_warning_audio_warning_audio_duration",
        ),
    )
    op.create_index(
        "uq_warning_audio_one_active_category",
        "warning_audio",
        ["category"],
        unique=True,
        postgresql_where=sa.text("active"),
    )

    op.create_table(
        "warning_presets",
        sa.Column("id", sa.Text(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("volume", sa.Integer(), nullable=False),
        sa.Column("fort_mode", sa.Text(), nullable=False),
        sa.Column("steps_json", postgresql.JSONB(), nullable=False),
        sa.Column(
            "active", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "volume >= 0 AND volume <= 100",
            name="ck_warning_presets_warning_preset_volume",
        ),
        sa.CheckConstraint(
            "fort_mode IN ('whole_sequence','alarm_only','off')",
            name="ck_warning_presets_warning_preset_fort_mode",
        ),
    )

    op.create_table(
        "warning_auto_settings",
        sa.Column(
            "node_id", sa.Text(), sa.ForeignKey("edge_nodes.node_id"), primary_key=True
        ),
        sa.Column(
            "enabled", sa.Boolean(), nullable=False, server_default=sa.text("false")
        ),
        sa.Column(
            "shadow_mode", sa.Boolean(), nullable=False, server_default=sa.text("true")
        ),
        sa.Column(
            "radius_km", sa.Float(), nullable=False, server_default=sa.text("20")
        ),
        sa.Column(
            "cooldown_min", sa.Integer(), nullable=False, server_default=sa.text("10")
        ),
        sa.Column("volume", sa.Integer(), nullable=False, server_default=sa.text("80")),
        sa.Column(
            "preset_id", sa.Text(), sa.ForeignKey("warning_presets.id"), nullable=True
        ),
        sa.Column(
            "validation_status",
            sa.Text(),
            nullable=False,
            server_default=sa.text("'pending'"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.CheckConstraint(
            "radius_km > 0 AND radius_km <= 100",
            name="ck_warning_auto_settings_warning_auto_radius",
        ),
        sa.CheckConstraint(
            "cooldown_min >= 1 AND cooldown_min <= 1440",
            name="ck_warning_auto_settings_warning_auto_cooldown",
        ),
        sa.CheckConstraint(
            "volume >= 0 AND volume <= 100",
            name="ck_warning_auto_settings_warning_auto_volume",
        ),
        sa.CheckConstraint(
            "validation_status IN ('pending','validated','rejected')",
            name="ck_warning_auto_settings_warning_auto_validation",
        ),
    )

    op.create_table(
        "warning_device_status",
        sa.Column(
            "node_id", sa.Text(), sa.ForeignKey("edge_nodes.node_id"), primary_key=True
        ),
        sa.Column("device", sa.Text(), primary_key=True),
        sa.Column("health", sa.Text(), nullable=False),
        sa.Column("detail", sa.Text(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "device IN ('relay','fort','speaker','soundcard','as3935')",
            name="ck_warning_device_status_warning_device_name",
        ),
        sa.CheckConstraint(
            "health IN ('ready','active','fault','unknown')",
            name="ck_warning_device_status_warning_device_health",
        ),
    )

    op.create_table(
        "warning_activations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "node_id", sa.Text(), sa.ForeignKey("edge_nodes.node_id"), nullable=False
        ),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("source", sa.Text(), nullable=False),
        sa.Column("siren_duration_sec", sa.Integer(), nullable=True),
        sa.Column(
            "audio_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("warning_audio.id"),
            nullable=True,
        ),
        sa.Column(
            "preset_id", sa.Text(), sa.ForeignKey("warning_presets.id"), nullable=True
        ),
        sa.Column("volume", sa.Integer(), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("trigger_json", postgresql.JSONB(), nullable=True),
        sa.Column("result", sa.Text(), nullable=False),
        sa.Column("requested_by", sa.Text(), nullable=False),
        sa.Column(
            "requested_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("stop_requested_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("command_payload_json", postgresql.JSONB(), nullable=False),
        sa.Column("stop_command_payload_json", postgresql.JSONB(), nullable=True),
        sa.CheckConstraint(
            "mode IN ('siren','speaker','both')",
            name="ck_warning_activations_warning_activation_mode",
        ),
        sa.CheckConstraint(
            "source IN ('manual','automatic','shadow')",
            name="ck_warning_activations_warning_activation_source",
        ),
        sa.CheckConstraint(
            "result IN ('queued','acknowledged','executing','success','failed','stopped','dry_run')",
            name="ck_warning_activations_warning_activation_result",
        ),
        sa.CheckConstraint(
            "volume >= 0 AND volume <= 100",
            name="ck_warning_activations_warning_activation_volume",
        ),
        sa.CheckConstraint(
            "siren_duration_sec IS NULL OR (siren_duration_sec >= 1 AND siren_duration_sec <= 60)",
            name="ck_warning_activations_warning_activation_duration",
        ),
    )
    op.create_index(
        "ix_warning_activations_node_requested_at",
        "warning_activations",
        ["node_id", sa.text("requested_at DESC")],
    )
    op.create_index(
        "ix_warning_activations_result_requested_at",
        "warning_activations",
        ["result", sa.text("requested_at DESC")],
    )

    op.create_table(
        "warning_activation_timeline",
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column(
            "activation_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("warning_activations.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("message", sa.Text(), nullable=True),
        sa.Column("details_json", postgresql.JSONB(), nullable=True),
        sa.Column("reported_by", sa.Text(), nullable=True),
        sa.Column("reported_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint(
            "activation_id",
            "status",
            "reported_at",
            name="uq_warning_activation_timeline_status_time",
        ),
    )
    op.create_index(
        "ix_warning_activation_timeline_activation_reported_at",
        "warning_activation_timeline",
        ["activation_id", sa.text("reported_at DESC")],
    )


def downgrade() -> None:
    op.drop_table("warning_activation_timeline")
    op.drop_table("warning_activations")
    op.drop_table("warning_device_status")
    op.drop_table("warning_auto_settings")
    op.drop_table("warning_presets")
    op.drop_table("warning_audio")
