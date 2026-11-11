"""workspace plans and monthly scan usage

Revision ID: 0004
Revises: 0003
Create Date: 2026-11-11 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0004'
down_revision: Union[str, Sequence[str], None] = '0003'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Existing workspaces start on the Free plan.
    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.add_column(sa.Column('plan', sa.String(), nullable=False, server_default='FREE'))
        batch_op.add_column(sa.Column('receipt_limit_override', sa.Integer(), nullable=True))

    # One row per workspace per month; a new month starts a new row at 0.
    op.create_table(
        'workspace_usage',
        sa.Column('workspace_id', sa.String(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('month', sa.String(length=7), nullable=False),  # YYYY-MM, Cambodia time
        sa.Column('scans', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('workspace_id', 'month'),
    )


def downgrade() -> None:
    op.drop_table('workspace_usage')
    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.drop_column('receipt_limit_override')
        batch_op.drop_column('plan')
