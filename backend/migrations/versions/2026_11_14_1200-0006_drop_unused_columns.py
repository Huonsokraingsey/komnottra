"""drop columns nothing uses any more

- users.password_hash: sign-in is Google only
- workspaces.invite_code: people join through email invites (workspace_invites)

Revision ID: 0006
Revises: 0005
Create Date: 2026-11-14 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0006'
down_revision: Union[str, Sequence[str], None] = '0005'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.drop_index('ix_workspaces_invite_code')
        batch_op.drop_column('invite_code')
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_column('password_hash')


def downgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('password_hash', sa.String(), nullable=True))
    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.add_column(sa.Column('invite_code', sa.String(), nullable=True))
        batch_op.create_index('ix_workspaces_invite_code', ['invite_code'], unique=True)
