"""refunds

payments: when a payment was marked as refunded (status REFUNDED), by whom, and a note.

Revision ID: 0012
Revises: 0011
Create Date: 2026-11-20 09:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0012'
down_revision: Union[str, Sequence[str], None] = '0011'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('payments') as batch:
        batch.add_column(sa.Column('refunded_at', sa.DateTime(), nullable=True))
        batch.add_column(sa.Column('refunded_by', sa.String(), nullable=True))
        batch.add_column(sa.Column('refund_note', sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('payments') as batch:
        batch.drop_column('refund_note')
        batch.drop_column('refunded_by')
        batch.drop_column('refunded_at')
