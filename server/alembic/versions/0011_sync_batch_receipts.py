"""add immutable sync batch receipts

Revision ID: 0011
Revises: 0010
Create Date: 2026-12-07
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "sync_receipts",
        sa.Column("node_id", sa.Text(), nullable=False),
        sa.Column("run_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("table_name", sa.Text(), nullable=False),
        sa.Column("db_epoch", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("request_digest", sa.Text(), nullable=False),
        sa.Column("status", sa.Text(), nullable=False),
        sa.Column("accepted", sa.Integer(), nullable=False),
        sa.Column(
            "rejected",
            postgresql.JSONB(astext_type=sa.Text()),
            nullable=False,
            server_default=sa.text("'[]'::jsonb"),
        ),
        sa.Column("accepted_last_edge_id", sa.BigInteger(), nullable=True),
        sa.Column("accepted_last_change_seq", sa.BigInteger(), nullable=True),
        sa.Column(
            "created_at_utc",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.text("now()"),
        ),
        sa.ForeignKeyConstraint(["node_id"], ["edge_nodes.node_id"]),
        sa.ForeignKeyConstraint(["run_id"], ["sync_runs.run_id"]),
        sa.PrimaryKeyConstraint("node_id", "run_id", "table_name"),
    )
    op.create_index(
        "ix_sync_receipts_node_run_table",
        "sync_receipts",
        ["node_id", "run_id", "table_name"],
    )


def downgrade() -> None:
    op.drop_index("ix_sync_receipts_node_run_table", table_name="sync_receipts")
    op.drop_table("sync_receipts")
