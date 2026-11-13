"""plans belong to accounts; people can be in several workspaces

- workspace_members: who is in which workspace, with a role and department there
  (replaces users.workspace_id / users.role / users.department)
- subscriptions: one plan per owner account (replaces workspaces.plan)
- account_usage: monthly scans across all of an owner's workspaces
- workspaces.locked: set when the owner's plan allows fewer workspaces

Existing rows are not carried over: reset the database after this migration.

Revision ID: 0005
Revises: 0004
Create Date: 2026-11-13 12:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0005'
down_revision: Union[str, Sequence[str], None] = '0004'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'workspace_members',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('workspace_id', sa.String(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('role', sa.String(), nullable=False, server_default='MEMBER'),
        sa.Column('department', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('workspace_id', 'user_id', name='uq_workspace_member'),
    )
    op.create_index('ix_workspace_members_workspace_id', 'workspace_members', ['workspace_id'])
    op.create_index('ix_workspace_members_user_id', 'workspace_members', ['user_id'])

    op.create_table(
        'subscriptions',
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('plan', sa.String(), nullable=False, server_default='FREE'),
        sa.Column('scheduled_plan', sa.String(), nullable=True),
        sa.Column('scheduled_for', sa.String(length=10), nullable=True),
        sa.Column('receipt_limit_override', sa.Integer(), nullable=True),
        sa.Column('workspace_limit_override', sa.Integer(), nullable=True),
        sa.Column('active_choice_month', sa.String(length=7), nullable=True),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('user_id'),
    )

    op.create_table(
        'account_usage',
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('month', sa.String(length=7), nullable=False),  # YYYY-MM, Cambodia time
        sa.Column('scans', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('user_id', 'month'),
    )

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_constraint('users_workspace_id_fkey', type_='foreignkey')
        batch_op.drop_column('workspace_id')
        batch_op.drop_column('role')
        batch_op.drop_column('department')
        batch_op.add_column(sa.Column('current_workspace_id', sa.String(), nullable=True))
        batch_op.create_foreign_key(
            'users_current_workspace_id_fkey', 'workspaces', ['current_workspace_id'], ['id'], ondelete='SET NULL'
        )

    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.drop_column('plan')
        batch_op.drop_column('receipt_limit_override')
        batch_op.add_column(sa.Column('locked', sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.alter_column('owner_id', existing_type=sa.String(), nullable=False)
        batch_op.create_foreign_key('workspaces_owner_id_fkey', 'users', ['owner_id'], ['id'])
        batch_op.create_index('ix_workspaces_owner_id', ['owner_id'])

    # Deleting a workspace takes its receipts and columns with it.
    with op.batch_alter_table('receipts', schema=None) as batch_op:
        batch_op.drop_constraint('receipts_workspace_id_fkey', type_='foreignkey')
        batch_op.create_foreign_key(
            'receipts_workspace_id_fkey', 'workspaces', ['workspace_id'], ['id'], ondelete='CASCADE'
        )
    with op.batch_alter_table('workspace_columns', schema=None) as batch_op:
        batch_op.drop_constraint('workspace_columns_workspace_id_fkey', type_='foreignkey')
        batch_op.create_foreign_key(
            'workspace_columns_workspace_id_fkey', 'workspaces', ['workspace_id'], ['id'], ondelete='CASCADE'
        )


def downgrade() -> None:
    with op.batch_alter_table('workspace_columns', schema=None) as batch_op:
        batch_op.drop_constraint('workspace_columns_workspace_id_fkey', type_='foreignkey')
        batch_op.create_foreign_key('workspace_columns_workspace_id_fkey', 'workspaces', ['workspace_id'], ['id'])
    with op.batch_alter_table('receipts', schema=None) as batch_op:
        batch_op.drop_constraint('receipts_workspace_id_fkey', type_='foreignkey')
        batch_op.create_foreign_key('receipts_workspace_id_fkey', 'workspaces', ['workspace_id'], ['id'])

    with op.batch_alter_table('workspaces', schema=None) as batch_op:
        batch_op.drop_index('ix_workspaces_owner_id')
        batch_op.drop_constraint('workspaces_owner_id_fkey', type_='foreignkey')
        batch_op.alter_column('owner_id', existing_type=sa.String(), nullable=True)
        batch_op.drop_column('locked')
        batch_op.add_column(sa.Column('receipt_limit_override', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('plan', sa.String(), nullable=False, server_default='FREE'))

    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_constraint('users_current_workspace_id_fkey', type_='foreignkey')
        batch_op.drop_column('current_workspace_id')
        batch_op.add_column(sa.Column('department', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('role', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('workspace_id', sa.String(), nullable=True))
        batch_op.create_foreign_key('users_workspace_id_fkey', 'workspaces', ['workspace_id'], ['id'])

    op.drop_table('account_usage')
    op.drop_table('subscriptions')
    op.drop_index('ix_workspace_members_user_id', table_name='workspace_members')
    op.drop_index('ix_workspace_members_workspace_id', table_name='workspace_members')
    op.drop_table('workspace_members')
