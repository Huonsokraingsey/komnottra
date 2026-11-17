"""payment received emails

payments.emailed_at: when the "payment received" email went out. The daily job
retries payments that don't have it yet.

Revision ID: 0008
Revises: 0007
Create Date: 2026-11-18 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0008'
down_revision: Union[str, Sequence[str], None] = '0007'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column('payments', sa.Column('emailed_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column('payments', 'emailed_at')
