"""enterprise deals

subscriptions: the Enterprise deal's monthly price, and the deal already paid for the next
period (receipts, workspaces, price), which takes over on the billing date.

Revision ID: 0011
Revises: 0010
Create Date: 2026-11-19 20:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0011'
down_revision: Union[str, Sequence[str], None] = '0010'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('subscriptions') as batch:
        batch.add_column(sa.Column('deal_price_cents', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('next_receipt_limit', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('next_workspace_limit', sa.Integer(), nullable=True))
        batch.add_column(sa.Column('next_deal_price_cents', sa.Integer(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('subscriptions') as batch:
        batch.drop_column('next_deal_price_cents')
        batch.drop_column('next_workspace_limit')
        batch.drop_column('next_receipt_limit')
        batch.drop_column('deal_price_cents')
