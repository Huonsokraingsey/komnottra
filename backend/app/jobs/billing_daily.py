"""
The daily billing run, at 08:00 Phnom Penh time (and once at start-up):

1. Brings every paid account up to today, so an unpaid plan goes to Free on its billing
   date even if nobody signs in (requests do the same thing; this just doesn't wait).
2. Emails a renewal reminder 7 days before the billing date, when the next period isn't paid.
3. Emails "your plan ended" when a paid plan went to Free unpaid.
4. Sends "payment received" emails that failed when the payment was recorded.
5. Closes online checkouts nobody paid (one last check with the payment provider first).

Every step is safe to run more than once: emails sent are recorded (on the subscription,
or on the payment), and an email that fails to send is tried again on the next run.

  python -m app.jobs.billing_daily          # keeps running (the komnottra-billing container)
  python -m app.jobs.billing_daily --once   # one run, then exit
"""
import logging
import sys
import time
from datetime import date, datetime, time as dtime, timedelta
from typing import Dict, Optional

from sqlalchemy.orm import Session

from app.core.billing_dates import CAMBODIA_TZ, today_kh
from app.core.plans import PLANS, plan_key, price_cents
from app.database import SessionLocal
from app.models.entities import Subscription, User
from app.services.billing import FREE, billing_status, renewal_plan, renews_on, roll_forward
from app.services.email import send_plan_ended, send_renewal_reminder
from app.services.checkout import close_stale_checkouts
from app.services.payments import send_payment_email, unsent_payment_emails
from app.services.subscriptions import owned_workspaces, sync_workspace_locks

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("komnottra.billing")

RUN_AT_HOUR = 8  # Phnom Penh time
ENDED_EMAIL_WITHIN_DAYS = 3  # after a longer outage, don't send news that old
PAYMENT_EMAIL_WITHIN_DAYS = 3


def _process(db: Session, sub: Subscription, today: date, counts: Dict[str, int]) -> None:
    if roll_forward(sub, today):
        sync_workspace_locks(db, sub)
        db.commit()
        counts["rolled"] += 1

    user = db.get(User, sub.user_id)
    if user is None:
        return

    if billing_status(sub, today) == "due_soon" and sub.reminder_sent_for != sub.period_end:
        plan = renewal_plan(sub)
        if send_renewal_reminder(
            to=user.email, name=user.name, plan_name=PLANS[plan]["name"], price_cents=price_cents(plan),
            renews_on=renews_on(sub), period_end=sub.period_end,
        ):
            sub.reminder_sent_for = sub.period_end
            db.commit()
            counts["reminders"] += 1

    if (
        plan_key(sub) == FREE
        and sub.lapsed_plan in PLANS
        and sub.lapsed_on is not None
        and sub.ended_email_sent_for != sub.lapsed_on
        and (today - sub.lapsed_on).days <= ENDED_EMAIL_WITHIN_DAYS
    ):
        locked = sum(1 for w in owned_workspaces(db, sub.user_id) if w.locked)
        if send_plan_ended(
            to=user.email, name=user.name, plan_name=PLANS[sub.lapsed_plan]["name"],
            ended_on=sub.lapsed_on, locked_count=locked,
        ):
            sub.ended_email_sent_for = sub.lapsed_on
            db.commit()
            counts["ended"] += 1


def run_once(today: Optional[date] = None, db: Optional[Session] = None) -> Dict[str, int]:
    """One pass over every account. Returns how many were rolled forward and emailed."""
    today = today or today_kh()
    own_session = db is None
    db = db or SessionLocal()
    counts = {"accounts": 0, "rolled": 0, "reminders": 0, "ended": 0, "payment_emails": 0, "checkouts_closed": 0, "errors": 0}
    try:
        user_ids = [row[0] for row in db.query(Subscription.user_id).all()]
        for user_id in user_ids:
            counts["accounts"] += 1
            try:
                sub = db.get(Subscription, user_id)
                if sub is not None:
                    _process(db, sub, today, counts)
            except Exception:  # one account's problem mustn't stop the others
                db.rollback()
                counts["errors"] += 1
                logger.exception("Billing run failed for account %s", user_id)

        since = datetime.combine(today - timedelta(days=PAYMENT_EMAIL_WITHIN_DAYS), dtime.min)
        for payment in unsent_payment_emails(db, since):
            if send_payment_email(db, payment):
                counts["payment_emails"] += 1
        try:
            counts["checkouts_closed"] = close_stale_checkouts(db)
        except Exception:
            db.rollback()
            counts["errors"] += 1
            logger.exception("Closing stale checkouts failed")
    finally:
        if own_session:
            db.close()
    logger.info("Billing run for %s: %s", today, counts)
    return counts


def _seconds_until_next_run(now: datetime) -> float:
    now = now.astimezone(CAMBODIA_TZ)
    run = now.replace(hour=RUN_AT_HOUR, minute=0, second=0, microsecond=0)
    if run <= now:
        run += timedelta(days=1)
    return (run - now).total_seconds()


def main(argv) -> None:
    if "--once" in argv[1:]:
        run_once()
        return
    while True:
        try:
            run_once()
        except Exception:  # e.g. the database restarting: try again at the next run
            logger.exception("Billing run failed")
        wait = _seconds_until_next_run(datetime.now(CAMBODIA_TZ))
        logger.info("Next billing run in %.1f hours", wait / 3600)
        time.sleep(wait)


if __name__ == "__main__":
    main(sys.argv)
