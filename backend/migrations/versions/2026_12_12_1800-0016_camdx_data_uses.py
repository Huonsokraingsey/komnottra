"""Books from GDT e-invoices, and credit passport grants

receipts.gdt_document_id links a receipt to the MEF commercial document it was added from
(unique per workspace). data_grants holds an owner's consent for a bank or lender to read
the workspace's credit passport through CamDX.

Revision ID: 0016
Revises: 0015
Create Date: 2026-12-12 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0016'
down_revision: Union[str, Sequence[str], None] = '0015'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table('receipts') as batch:
        batch.add_column(sa.Column('gdt_document_id', sa.String(), nullable=True))
        batch.create_unique_constraint('uq_receipts_gdt_document', ['workspace_id', 'gdt_document_id'])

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


def downgrade() -> None:
    op.drop_index('ix_data_grants_workspace_id', table_name='data_grants')
    op.drop_table('data_grants')
    with op.batch_alter_table('receipts') as batch:
        batch.drop_constraint('uq_receipts_gdt_document', type_='unique')
        batch.drop_column('gdt_document_id')
