"""vat_form_edits: the owner's changes to a month's Form VAT 200 before filing

Revision ID: 0020
Revises: 0019
"""
import sqlalchemy as sa
from alembic import op

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "vat_form_edits",
        sa.Column("id", sa.String(), primary_key=True),
        sa.Column("workspace_id", sa.String(), sa.ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False),
        sa.Column("period", sa.String(), nullable=False),
        sa.Column("fields", sa.Text(), nullable=False),
        sa.Column("updated_by_id", sa.String(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("workspace_id", "period", name="uq_vat_form_edits_period"),
    )
    op.create_index("ix_vat_form_edits_workspace_id", "vat_form_edits", ["workspace_id"])


def downgrade() -> None:
    op.drop_index("ix_vat_form_edits_workspace_id", table_name="vat_form_edits")
    op.drop_table("vat_form_edits")
