"""NBC live exchange rate

fx_rates keeps the NBC official rate, one row per pair and day. Workspaces already have
rate_mode (NBC_AUTO or MANUAL); NBC_AUTO ones now follow the latest rate here.

Revision ID: 0015
Revises: 0014
Create Date: 2026-12-12 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0015'
down_revision: Union[str, Sequence[str], None] = '0014'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'fx_rates',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('pair', sa.String(), nullable=False),
        sa.Column('rate', sa.Float(), nullable=False),
        sa.Column('rate_date', sa.Date(), nullable=False),
        sa.Column('source', sa.String(), nullable=False),
        sa.Column('fetched_at', sa.DateTime(), nullable=False),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('pair', 'rate_date', name='uq_fx_rates_pair_date'),
    )
    op.create_index('ix_fx_rates_rate_date', 'fx_rates', ['rate_date'])


def downgrade() -> None:
    op.drop_index('ix_fx_rates_rate_date', table_name='fx_rates')
    op.drop_table('fx_rates')
