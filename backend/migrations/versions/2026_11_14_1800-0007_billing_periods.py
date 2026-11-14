"""billing periods and payments

- subscriptions: each account has its own billing day and current period; a paid plan
  continues only while it is paid (paid_until). Scheduled downgrades (scheduled_plan /
  scheduled_for) become next_plan, applied when the next paid period starts.
- payments: one row per payment, with the days it covers.
- account_usage / workspace_usage: counted per billing period (keyed by its first day)
  instead of per calendar month. The old monthly counts are not carried over.

Existing subscriptions start a period today; paid plans are paid until its end.

Revision ID: 0007
Revises: 0006
Create Date: 2026-11-14 18:00:00

"""
import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '0007'
down_revision: Union[str, Sequence[str], None] = '0006'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _first_period():
    """A period starting today (Cambodia time). Kept here so the migration never changes with app code."""
    today = datetime.now(timezone(timedelta(hours=7))).date()
    y, m = divmod(today.month, 12)
    year, month = today.year + y, m + 1
    nxt = date(year, month, min(today.day, calendar.monthrange(year, month)[1]))
    return today, nxt - timedelta(days=1)


def _usage_table(name: str, owner_col: str, owner_fk: str) -> None:
    op.create_table(
        name,
        sa.Column(owner_col, sa.String(), sa.ForeignKey(owner_fk, ondelete='CASCADE'), nullable=False),
        sa.Column('period_start', sa.Date(), nullable=False),
        sa.Column('scans', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('updated_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint(owner_col, 'period_start'),
    )


def upgrade() -> None:
    with op.batch_alter_table('subscriptions', schema=None) as batch_op:
        batch_op.add_column(sa.Column('billing_day', sa.Integer(), nullable=True))
        batch_op.add_column(sa.Column('period_start', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('period_end', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('paid_until', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('next_plan', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('active_choice_period', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('lapsed_plan', sa.String(), nullable=True))
        batch_op.add_column(sa.Column('lapsed_on', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('reminder_sent_for', sa.Date(), nullable=True))
        batch_op.add_column(sa.Column('ended_email_sent_for', sa.Date(), nullable=True))
        batch_op.drop_column('scheduled_plan')
        batch_op.drop_column('scheduled_for')
        batch_op.drop_column('active_choice_month')

    start, end = _first_period()
    subs = sa.table(
        'subscriptions',
        sa.column('plan', sa.String()),
        sa.column('billing_day', sa.Integer()),
        sa.column('period_start', sa.Date()),
        sa.column('period_end', sa.Date()),
        sa.column('paid_until', sa.Date()),
    )
    op.execute(subs.update().values(billing_day=start.day, period_start=start, period_end=end))
    op.execute(subs.update().where(subs.c.plan != 'FREE').values(paid_until=end))

    with op.batch_alter_table('subscriptions', schema=None) as batch_op:
        batch_op.alter_column('billing_day', existing_type=sa.Integer(), nullable=False)
        batch_op.alter_column('period_start', existing_type=sa.Date(), nullable=False)
        batch_op.alter_column('period_end', existing_type=sa.Date(), nullable=False)

    op.create_table(
        'payments',
        sa.Column('id', sa.String(), nullable=False),
        sa.Column('user_id', sa.String(), sa.ForeignKey('users.id', ondelete='CASCADE'), nullable=False),
        sa.Column('plan', sa.String(), nullable=False),
        sa.Column('kind', sa.String(), nullable=False),
        sa.Column('amount_cents', sa.Integer(), nullable=False),
        sa.Column('currency', sa.String(length=3), nullable=False, server_default='USD'),
        sa.Column('status', sa.String(), nullable=False, server_default='PAID'),
        sa.Column('provider', sa.String(), nullable=False),
        sa.Column('provider_ref', sa.String(), nullable=True),
        sa.Column('covers_from', sa.Date(), nullable=False),
        sa.Column('covers_to', sa.Date(), nullable=False),
        sa.Column('note', sa.String(), nullable=True),
        sa.Column('created_at', sa.DateTime(), nullable=True),
        sa.Column('paid_at', sa.DateTime(), nullable=True),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('provider_ref', name='uq_payments_provider_ref'),
    )
    op.create_index('ix_payments_user_id', 'payments', ['user_id'])

    # Counted per billing period from now on; monthly counts are test data and start over.
    op.drop_table('account_usage')
    op.drop_table('workspace_usage')
    _usage_table('account_usage', 'user_id', 'users.id')
    _usage_table('workspace_usage', 'workspace_id', 'workspaces.id')


def downgrade() -> None:
    op.drop_table('workspace_usage')
    op.drop_table('account_usage')
    for name, owner_col, owner_fk in (
        ('account_usage', 'user_id', 'users.id'),
        ('workspace_usage', 'workspace_id', 'workspaces.id'),
    ):
        op.create_table(
            name,
            sa.Column(owner_col, sa.String(), sa.ForeignKey(owner_fk, ondelete='CASCADE'), nullable=False),
            sa.Column('month', sa.String(length=7), nullable=False),
            sa.Column('scans', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('updated_at', sa.DateTime(), nullable=True),
            sa.PrimaryKeyConstraint(owner_col, 'month'),
        )

    op.drop_index('ix_payments_user_id', table_name='payments')
    op.drop_table('payments')

    with op.batch_alter_table('subscriptions', schema=None) as batch_op:
        batch_op.add_column(sa.Column('active_choice_month', sa.String(length=7), nullable=True))
        batch_op.add_column(sa.Column('scheduled_for', sa.String(length=10), nullable=True))
        batch_op.add_column(sa.Column('scheduled_plan', sa.String(), nullable=True))
        for col in ('ended_email_sent_for', 'reminder_sent_for', 'lapsed_on', 'lapsed_plan', 'active_choice_period',
                    'next_plan', 'paid_until', 'period_end', 'period_start', 'billing_day'):
            batch_op.drop_column(col)
