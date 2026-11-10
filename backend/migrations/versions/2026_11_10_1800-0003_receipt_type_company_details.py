"""receipt type (income/expense) and workspace company details for GDT reports

Revision ID: 0003
Revises: 0002
Create Date: 2026-11-10 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0003'
down_revision: Union[str, Sequence[str], None] = '0002'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # Existing rows (if any) become EXPENSE through the server default.
    with op.batch_alter_table('receipts', schema=None) as batch_op:
        batch_op.add_column(sa.Column('type', sa.String(), nullable=False, server_default='EXPENSE'))

    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.add_column(sa.Column('company_tin', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('company_address', sa.Text(), nullable=True))
        batch_op.add_column(sa.Column('name_km', sa.String(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.drop_column('name_km')
        batch_op.drop_column('company_address')
        batch_op.drop_column('company_tin')

    with op.batch_alter_table('receipts', schema=None) as batch_op:
        batch_op.drop_column('type')
