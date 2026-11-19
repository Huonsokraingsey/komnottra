"""admin actions

admin_actions: a log of everything done by hand to a customer's plan or payments (the
admin page and `python -m app.admin`). checkouts gets how a NEEDS_REVIEW one was handled.

Revision ID: 0010
Revises: 0009
Create Date: 2026-11-19 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0010'
down_revision: Union[str, Sequence[str], None] = '0009'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'admin_actions',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('admin', sa.String(), nullable=False),
        sa.Column('action', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), nullable=True),
        sa.Column('user_email', sa.String(), nullable=True),
        sa.Column('summary', sa.String(), nullable=False),
        sa.Column('details', sa.Text(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='SET NULL'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_admin_actions_user_id', 'admin_actions', ['user_id'])
    op.create_index('ix_admin_actions_created_at', 'admin_actions', ['created_at'])
    with op.batch_alter_table('checkouts') as batch:
        batch.add_column(sa.Column('handled_note', sa.String(), nullable=True))
        batch.add_column(sa.Column('handled_by', sa.String(), nullable=True))
        batch.add_column(sa.Column('handled_at', sa.DateTime(), nullable=True))


def downgrade() -> None:
    with op.batch_alter_table('checkouts') as batch:
        batch.drop_column('handled_at')
        batch.drop_column('handled_by')
        batch.drop_column('handled_note')
    op.drop_index('ix_admin_actions_created_at', table_name='admin_actions')
    op.drop_index('ix_admin_actions_user_id', table_name='admin_actions')
    op.drop_table('admin_actions')
