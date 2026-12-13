"""CamDX supplier checks

receipts get the result of the supplier check through CamDX (tin_status, tin_checked_at,
tin_request_id, supplier_check_json); exchange_log records every CamDX call.

Revision ID: 0014
Revises: 0013
Create Date: 2026-12-12 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0014'
down_revision: Union[str, Sequence[str], None] = '0013'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('receipts') as batch:
        batch.add_column(sa.Column('tin_status', sa.String(), nullable=True))
        batch.add_column(sa.Column('tin_checked_at', sa.DateTime(), nullable=True))
        batch.add_column(sa.Column('tin_request_id', sa.String(), nullable=True))
        batch.add_column(sa.Column('supplier_check_json', sa.Text(), nullable=True))

    op.create_table(
        'exchange_log',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('direction', sa.String(), nullable=False),
        sa.Column('workspace_id', sa.String(), nullable=True),
        sa.Column('counterparty', sa.String(), nullable=False),
        sa.Column('service', sa.String(), nullable=False),
        sa.Column('request_id', sa.String(), nullable=True),
        sa.Column('status_code', sa.Integer(), nullable=True),
        sa.Column('ok', sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column('summary', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=True),
    )
    op.create_index('ix_exchange_log_workspace_id', 'exchange_log', ['workspace_id'])
    op.create_index('ix_exchange_log_created_at', 'exchange_log', ['created_at'])


def downgrade() -> None:
    op.drop_index('ix_exchange_log_created_at', table_name='exchange_log')
    op.drop_index('ix_exchange_log_workspace_id', table_name='exchange_log')
    op.drop_table('exchange_log')
    with op.batch_alter_table('receipts') as batch:
        batch.drop_column('supplier_check_json')
        batch.drop_column('tin_request_id')
        batch.drop_column('tin_checked_at')
        batch.drop_column('tin_status')
