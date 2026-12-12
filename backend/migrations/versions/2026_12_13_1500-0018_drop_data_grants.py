"""Drop data_grants: the credit passport and lender grants were taken out (VAT refund only)

Downgrade recreates the empty table as revision 0016 made it.

Revision ID: 0018
Revises: 0017
Create Date: 2026-12-13 15:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0018'
down_revision: Union[str, Sequence[str], None] = '0017'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.drop_index('ix_data_grants_workspace_id', table_name='data_grants')
    op.drop_table('data_grants')


def downgrade() -> None:
    op.create_table(
        'data_grants',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('workspace_id', sa.String(), nullable=False),
        sa.Column('consumer_id', sa.String(), nullable=False),
        sa.Column('consumer_name', sa.String(), nullable=False),
        sa.Column('scope', sa.Text(), nullable=False),
        sa.Column('purpose', sa.String(), nullable=True),
        sa.Column('secret_hash', sa.String(), nullable=False),
        sa.Column('created_by_id', sa.String(), nullable=False),
        sa.Column('created_at', sa.DateTime(), nullable=False),
        sa.Column('expires_at', sa.DateTime(), nullable=False),
        sa.Column('revoked_at', sa.DateTime(), nullable=True),
        sa.Column('last_used_at', sa.DateTime(), nullable=True),
        sa.ForeignKeyConstraint(['workspace_id'], ['workspaces.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['created_by_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('secret_hash', name='uq_data_grants_secret_hash'),
    )
    op.create_index('ix_data_grants_workspace_id', 'data_grants', ['workspace_id'])
