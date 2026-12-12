"""workspaces.vat_refund_basis: exporter or QIP, who may ask for a VAT refund any month

Revision ID: 0019
Revises: 0018
"""
import sqlalchemy as sa
from alembic import op

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("workspaces", sa.Column("vat_refund_basis", sa.String(), nullable=True))


def downgrade() -> None:
    op.drop_column("workspaces", "vat_refund_basis")
