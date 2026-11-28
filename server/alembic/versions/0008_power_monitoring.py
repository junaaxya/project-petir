"""add Phase 8G power monitoring tables

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-28
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None

_HEALTH = "sensor_health IN ('ok','not_ready','overflow','error','unavailable')"
_CALIBRATION = "calibration_status IN ('nominal_unvalidated','multimeter_validated','invalid','unknown')"


def _common_columns():
    return [
        sa.Column("id", sa.BigInteger(), primary_key=True, autoincrement=True),
        sa.Column("node_id", sa.Text(), sa.ForeignKey("edge_nodes.node_id"), nullable=False),
        sa.Column("db_epoch", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("synced_at_utc", sa.DateTime(timezone=True), nullable=False, server_default=sa.text("now()")),
        sa.Column("ingest_run_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("sync_runs.run_id"), nullable=True),
    ]


def upgrade() -> None:
    op.create_table(
        "power_samples", *_common_columns(),
        sa.Column("edge_id", sa.BigInteger(), nullable=False),
        sa.Column("ts_pi_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.Text()), sa.Column("device", sa.Text()), sa.Column("sensor", sa.Text()),
        sa.Column("bus_voltage_v", sa.Double()), sa.Column("shunt_voltage_mv", sa.Double()),
        sa.Column("current_a", sa.Double()), sa.Column("power_w", sa.Double()), sa.Column("energy_wh", sa.Double()),
        sa.Column("conversion_ready", sa.Boolean(), nullable=False), sa.Column("overflow", sa.Boolean(), nullable=False),
        sa.Column("sensor_health", sa.Text(), nullable=False), sa.Column("calibration_status", sa.Text(), nullable=False),
        sa.Column("created_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("node_id", "db_epoch", "edge_id", name="uq_power_samples_node_id_db_epoch_edge_id"),
        sa.CheckConstraint("energy_wh IS NULL OR energy_wh >= 0", name="ck_power_samples_energy_nonnegative"),
        sa.CheckConstraint(_HEALTH, name="ck_power_samples_health"),
        sa.CheckConstraint(_CALIBRATION, name="ck_power_samples_calibration"),
    )
    op.create_index("ix_power_samples_node_id_ts_pi_utc", "power_samples", ["node_id", sa.text("ts_pi_utc DESC")])
    op.create_index("ix_power_samples_ts_pi_utc", "power_samples", [sa.text("ts_pi_utc DESC")])

    op.create_table(
        "power_minute_summary", *_common_columns(),
        sa.Column("change_seq", sa.BigInteger(), nullable=False),
        sa.Column("minute_utc", sa.DateTime(timezone=True), nullable=False),
        sa.Column("source", sa.Text(), nullable=False), sa.Column("device", sa.Text(), nullable=False),
        sa.Column("sample_count", sa.Integer()), sa.Column("ready_count", sa.Integer()),
        sa.Column("overflow_count", sa.Integer()), sa.Column("invalid_count", sa.Integer()),
        sa.Column("bus_voltage_avg_v", sa.Double()), sa.Column("bus_voltage_min_v", sa.Double()), sa.Column("bus_voltage_max_v", sa.Double()),
        sa.Column("shunt_voltage_avg_mv", sa.Double()), sa.Column("shunt_voltage_min_mv", sa.Double()), sa.Column("shunt_voltage_max_mv", sa.Double()),
        sa.Column("current_avg_a", sa.Double()), sa.Column("current_min_a", sa.Double()), sa.Column("current_max_a", sa.Double()),
        sa.Column("power_avg_w", sa.Double()), sa.Column("power_min_w", sa.Double()), sa.Column("power_max_w", sa.Double()),
        sa.Column("energy_wh_last", sa.Double()),
        sa.Column("conversion_ready", sa.Boolean(), nullable=False), sa.Column("overflow", sa.Boolean(), nullable=False),
        sa.Column("sensor_health", sa.Text(), nullable=False), sa.Column("calibration_status", sa.Text(), nullable=False),
        sa.Column("last_sample_ts_utc", sa.DateTime(timezone=True)), sa.Column("updated_at_utc", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("node_id", "minute_utc", "source", "device", name="uq_power_minute_summary_node_id_minute_utc_source_device"),
        sa.CheckConstraint("energy_wh_last IS NULL OR energy_wh_last >= 0", name="ck_power_summary_energy_nonnegative"),
        sa.CheckConstraint("(sample_count IS NULL OR sample_count >= 0) AND (ready_count IS NULL OR ready_count >= 0) AND (overflow_count IS NULL OR overflow_count >= 0) AND (invalid_count IS NULL OR invalid_count >= 0)", name="ck_power_summary_counts_nonnegative"),
        sa.CheckConstraint(_HEALTH, name="ck_power_summary_health"),
        sa.CheckConstraint(_CALIBRATION, name="ck_power_summary_calibration"),
    )
    op.create_index("ix_power_minute_summary_node_id_minute_utc", "power_minute_summary", ["node_id", sa.text("minute_utc DESC")])
    op.create_index("ix_power_minute_summary_minute_utc", "power_minute_summary", [sa.text("minute_utc DESC")])


def downgrade() -> None:
    op.drop_index("ix_power_minute_summary_minute_utc")
    op.drop_index("ix_power_minute_summary_node_id_minute_utc")
    op.drop_table("power_minute_summary")
    op.drop_index("ix_power_samples_ts_pi_utc")
    op.drop_index("ix_power_samples_node_id_ts_pi_utc")
    op.drop_table("power_samples")
