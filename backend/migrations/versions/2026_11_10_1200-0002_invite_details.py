"""invite details: who invited, and when the invite expires

Revision ID: 0002
Revises: 0001
Create Date: 2026-11-10 12:00:00

"""
from datetime import datetime, timedelta
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0002'
down_revision: Union[str, Sequence[str], None] = '0001'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('workspace_invites', schema=None) as batch_op:
        batch_op.add_column(sa.Column('invited_by_id', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('expires_at', sa.DateTime(), nullable=True))
        batch_op.create_foreign_key(
            'fk_workspace_invites_invited_by_id_users',
            'users', ['invited_by_id'], ['id'],
            ondelete='SET NULL',
        )

    # Invites that already exist get the standard 7 days from now.
    workspace_invites = sa.table(
        'workspace_invites',
        sa.column('status', sa.String()),
        sa.column('expires_at', sa.DateTime()),
    )
    op.execute(
        workspace_invites.update()
        .where(workspace_invites.c.status == 'PENDING')
        .values(expires_at=datetime.utcnow() + timedelta(days=7))
    )


def downgrade() -> None:
    with op.batch_alter_table('workspace_invites', schema=None) as batch_op:
        batch_op.drop_constraint('fk_workspace_invites_invited_by_id_users', type_='foreignkey')
        batch_op.drop_column('expires_at')
        batch_op.drop_column('invited_by_id')
