"""
Billing period date math. No database here.

Each account has a billing day (1–31): every period starts on that day of the month
and ends the day before the next one. Months without that day use their last day
instead, and the next month goes back to the real day (31 Jan → 28 Feb → 31 Mar).
All dates are Cambodia time.
"""
import calendar
from datetime import date, datetime, timedelta, timezone
from typing import Optional, Tuple

CAMBODIA_TZ = timezone(timedelta(hours=7))


def today_kh(now: Optional[datetime] = None) -> date:
    """Today's date in Phnom Penh."""
    return (now or datetime.now(CAMBODIA_TZ)).astimezone(CAMBODIA_TZ).date()


def to_kh_date(moment: Optional[datetime]) -> Optional[date]:
    """A stored UTC timestamp (naive) as a Cambodia date."""
    if moment is None:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return moment.astimezone(CAMBODIA_TZ).date()


def format_day(d: date) -> str:
    """"9 December 2026", as written in emails."""
    return f"{d.day} {d.strftime('%B %Y')}"


def on_billing_day(year: int, month: int, billing_day: int) -> date:
    """The billing day in that month, or the month's last day if the month is shorter."""
    last = calendar.monthrange(year, month)[1]
    return date(year, month, min(billing_day, last))


def add_months(start: date, n: int, billing_day: int) -> date:
    """The billing day n months after start's month (n can be negative)."""
    y, m = divmod(start.month - 1 + n, 12)
    return on_billing_day(start.year + y, m + 1, billing_day)


def period_from(start: date, billing_day: int) -> Tuple[date, date]:
    """The period starting on `start`: (first day, last day), both inclusive."""
    return start, add_months(start, 1, billing_day) - timedelta(days=1)


def period_containing(day: date, billing_day: int) -> Tuple[date, date]:
    """The period that `day` falls in."""
    start = on_billing_day(day.year, day.month, billing_day)
    if start > day:
        start = add_months(start, -1, billing_day)
    return period_from(start, billing_day)


def period_days(start: date, end: date) -> int:
    return (end - start).days + 1
