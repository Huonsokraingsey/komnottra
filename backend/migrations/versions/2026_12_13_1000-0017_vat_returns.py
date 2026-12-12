"""VAT returns: the month's VAT 200 boxes, Box 20 lines and the refund or carry-forward choice

Revision ID: 0017
Revises: 0016
Create Date: 2026-12-13 10:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0017'
down_revision: Union[str, Sequence[str], None] = '0016'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'vat_returns',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('workspace_id', sa.String(), nullable=False),
        sa.Column('period', sa.String(), nullable=False),
        sa.Column('choice', sa.String(), nullable=False),
        sa.Column('status', sa.String(), nullable=False),
        sa.Column('boxes', sa.Text(), nullable=False),
        sa.Column('lines', sa.Text(), nullable=False),
        sa.Column('result', sa.Text(), nullable=True),
        sa.Column('reference', sa.String(), nullable=True),
        sa.Column('decision_due', sa.String(), nullable=True),
        sa.Column('filed_by_id', sa.String(), nullable=False),
        sa.Column('filed_at', sa.DateTime(), nullable=False),
        sa.ForeignKeyConstraint(['workspace_id'], ['workspaces.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['filed_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('workspace_id', 'period', name='uq_vat_returns_period'),
    )
    op.create_index(op.f('ix_vat_returns_workspace_id'), 'vat_returns', ['workspace_id'], unique=False)


def downgrade() -> None:
    op.drop_index(op.f('ix_vat_returns_workspace_id'), table_name='vat_returns')
    op.drop_table('vat_returns')
