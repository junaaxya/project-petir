"""harden warning command delivery lifecycle

Revision ID: 0010
Revises: 0009
Create Date: 2026-12-04
"""

import sqlalchemy as sa
from alembic import op

revision = "0010"
down_revision = "0009"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("warning_activations", sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("warning_activations", sa.Column("idempotency_key", sa.Text(), nullable=True))
    op.add_column("warning_activations", sa.Column("claim_token", sa.Text(), nullable=True))
    op.add_column("warning_activations", sa.Column("claim_expires_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("warning_activation_timeline", sa.Column("callback_event_id", sa.Text(), nullable=True))
    # Existing production rows are historical and must never become deliverable.
    op.execute("UPDATE warning_activations SET expires_at = requested_at, idempotency_key = 'legacy:' || id::text")
    op.alter_column("warning_activations", "expires_at", nullable=False)
    op.alter_column("warning_activations", "idempotency_key", nullable=False)
    op.create_unique_constraint(
        "uq_warning_activation_idempotency", "warning_activations",
        ["node_id", "requested_by", "idempotency_key"],
    )
    op.create_index(
        "ix_warning_activations_delivery", "warning_activations",
        ["node_id", "result", "expires_at", "claim_expires_at"],
    )
    op.create_index(
        "uq_warning_activation_timeline_callback_event",
        "warning_activation_timeline",
        ["callback_event_id"],
        unique=True,
        postgresql_where=sa.text("callback_event_id IS NOT NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_warning_activation_timeline_callback_event", table_name="warning_activation_timeline")
    op.drop_column("warning_activation_timeline", "callback_event_id")
    op.drop_index("ix_warning_activations_delivery", table_name="warning_activations")
    op.drop_constraint("uq_warning_activation_idempotency", "warning_activations", type_="unique")
    op.drop_column("warning_activations", "claim_expires_at")
    op.drop_column("warning_activations", "claim_token")
    op.drop_column("warning_activations", "idempotency_key")
    op.drop_column("warning_activations", "expires_at")
