"""receipt photos

receipt_photos: one row per uploaded photo (one page). An empty receipt_id means the photo
is still in its uploader's tray; photos with the same stack_id are the pages of one receipt.
receipts.image_url goes: a receipt's photos are now its rows in receipt_photos. Existing
receipts keep their photo as page 1.

Revision ID: 0013
Revises: 0012
Create Date: 2026-11-20 14:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0013'
down_revision: Union[str, Sequence[str], None] = '0012'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'receipt_photos',
        sa.Column('id', sa.String(), primary_key=True),
        sa.Column('workspace_id', sa.String(), sa.ForeignKey('workspaces.id', ondelete='CASCADE'), nullable=False),
        sa.Column('uploaded_by_id', sa.String(), sa.ForeignKey('users.id'), nullable=False),
        sa.Column('image_url', sa.String(), nullable=False),
        sa.Column('stack_id', sa.String(), nullable=False),
        sa.Column('position', sa.Integer(), nullable=False, server_default='1'),
        sa.Column('receipt_id', sa.String(), sa.ForeignKey('receipts.id', ondelete='CASCADE'), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=False),
    )
    op.create_index('ix_receipt_photos_workspace_id', 'receipt_photos', ['workspace_id'])
    op.create_index('ix_receipt_photos_uploaded_by_id', 'receipt_photos', ['uploaded_by_id'])
    op.create_index('ix_receipt_photos_stack_id', 'receipt_photos', ['stack_id'])
    op.create_index('ix_receipt_photos_receipt_id', 'receipt_photos', ['receipt_id'])

    # Each existing receipt's photo becomes its page 1 (the receipt id doubles as the stack id).
    op.execute(
        "INSERT INTO receipt_photos (id, workspace_id, uploaded_by_id, image_url, stack_id, position, receipt_id, created_at) "
        "SELECT id, workspace_id, claimant_id, image_url, id, 1, id, COALESCE(created_at, CURRENT_TIMESTAMP) "
        "FROM receipts WHERE image_url IS NOT NULL AND image_url <> ''"
    )

    with op.batch_alter_table('receipts') as batch:
        batch.drop_column('image_url')


def downgrade() -> None:
    with op.batch_alter_table('receipts') as batch:
        batch.add_column(sa.Column('image_url', sa.String(), nullable=False, server_default=''))
    op.execute(
        "UPDATE receipts SET image_url = COALESCE((SELECT p.image_url FROM receipt_photos p "
        "WHERE p.receipt_id = receipts.id ORDER BY p.position LIMIT 1), '')"
    )
    op.drop_table('receipt_photos')
