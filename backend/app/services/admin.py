"""
The admin page (app/routers/admin.py) and `python -m app.admin`: looking at customers'
plans and payments, and the few things done to them by hand.

What an admin can do, and nothing else (so the plan always matches what was paid):
  record   a payment, or a free month (gift): start a plan, upgrade now, or next month
  deal     change an Enterprise deal's receipts and workspaces (this month or next)
  end      end the plan now (to Free), with a reason; refunds happen outside the app
  refund   mark a payment as refunded (the money was sent back outside the app): it stays in
           the history but no longer counts as money received; the plan isn't changed
Payments go through record_payment(), the same code as the customer's own Pay button, so
the rules are the same: one month ahead at most, upgrades for the difference by the day,
Smart and Growth at their listed price. Every change is written to admin_actions.

Admins see counts, never receipts or photos.
"""
import json
from datetime import date, datetime, time, timezone
from typing import Dict, List, Optional

from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.billing_dates import CAMBODIA_TZ, format_day, period_days, to_kh_date, today_kh
from app.core.plans import (
    ENTERPRISE, MIN_CHARGE_CENTS, PLANS, plan_key, plan_rank, price_cents, receipt_limit, user_limit, workspace_limit,
)
from app.jobs.billing_daily import PAYMENT_EMAIL_WITHIN_DAYS as PAYMENT_EMAIL_RETRY_DAYS
from app.models.entities import (
    AdminAction, Checkout, Payment, Receipt, Subscription, User, Workspace, WorkspaceMember,
)
from app.services.billing import (
    FREE, PaymentError, PaymentQuote, _prorate, billing_status, clear_deal, next_period, next_period_paid, quote,
    renewal_plan, renews_on,
)
from app.services.payments import MAX_DEAL_NUMBER, payment_reference, record_payment, send_payment_email
from app.services.subscriptions import get_subscription, owned_workspaces, set_plan_now, sync_workspace_locks
from app.services.usage import pending_invite_count, scans_used, workspace_scans

PAID_PLANS = [key for key in PLANS if key != FREE]
MAX_AMOUNT_CENTS = 100_000_00  # $100,000: anything bigger is a typo
TERMINAL = "terminal"  # `admin` for changes made with python -m app.admin


class AdminError(ValueError):
    """Something an admin asked for that can't be done, with the reason to show them."""


# ---------------------------------------------------------------------------
# Formatting
# ---------------------------------------------------------------------------

def _iso(moment: Optional[datetime]) -> Optional[str]:
    """A stored UTC time, marked as UTC for the browser."""
    return moment.isoformat() + "Z" if moment else None


def _day(d: Optional[date]) -> Optional[str]:
    return d.isoformat() if d else None


def _plan_name(key: Optional[str]) -> Optional[str]:
    return PLANS[key]["name"] if key in PLANS else key


def _money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


def _deal(receipts: Optional[int], workspaces: Optional[int], price: Optional[int]) -> Optional[dict]:
    if receipts is None and workspaces is None:
        return None
    return {"receipts": receipts, "workspaces": workspaces, "priceCents": price}


def _deal_text(receipts: Optional[int], workspaces: Optional[int]) -> str:
    return f"{receipts:,} receipts each month, {workspaces} workspace{'' if workspaces == 1 else 's'}"


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

def account_status(sub: Subscription, today: date) -> str:
    """
    free:     on Free, never paid (or paid long ago and nothing to say)
    ended:    on Free because a paid plan wasn't renewed
    active:   paid, nothing due within 7 days
    due_soon: paid, the next month isn't paid and starts within 7 days
    """
    if plan_key(sub) == FREE:
        return "ended" if sub.lapsed_plan else "free"
    return billing_status(sub, today)


def _start_of_month_utc(today: date) -> datetime:
    """The first moment of this month in Phnom Penh, as a stored (naive UTC) time."""
    start = datetime.combine(today.replace(day=1), time.min, tzinfo=CAMBODIA_TZ)
    return start.astimezone(timezone.utc).replace(tzinfo=None)


def customer_row(db: Session, user: User, sub: Subscription, workspace_count: int, today: date) -> dict:
    status = account_status(sub, today)
    paid = plan_key(sub) != FREE
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name or user.email.split("@")[0],
        "plan": plan_key(sub),
        "planName": _plan_name(plan_key(sub)),
        "status": status,
        "renewsOn": _day(renews_on(sub)) if paid else None,
        "renewalPlan": renewal_plan(sub) if paid else None,
        "endedPlan": sub.lapsed_plan if status == "ended" else None,
        "endedOn": _day(sub.lapsed_on) if status == "ended" else None,
        "receiptsUsed": scans_used(db, user.id, sub.period_start),
        "receiptLimit": receipt_limit(sub),
        "workspaces": workspace_count,
        "workspaceLimit": workspace_limit(sub),
        "hasDeal": plan_key(sub) == ENTERPRISE and sub.receipt_limit_override is not None,
        "signedUpAt": _iso(user.created_at),
    }


def all_customers(db: Session, today: Optional[date] = None) -> List[dict]:
    """Everyone who has signed in, newest first, each with their plan brought up to today."""
    today = today or today_kh()
    counts: Dict[str, int] = dict(
        db.query(Workspace.owner_id, func.count(Workspace.id)).group_by(Workspace.owner_id).all()
    )
    users = db.query(User).order_by(User.created_at.desc(), User.email.asc()).all()
    return [customer_row(db, u, get_subscription(db, u.id, today=today), counts.get(u.id, 0), today) for u in users]


def find_customers(db: Session, q: str = "", plan: str = "", status: str = "") -> List[dict]:
    rows = all_customers(db)
    q = q.strip().lower()
    if q:
        rows = [r for r in rows if q in r["email"].lower() or q in r["name"].lower()]
    if plan:
        rows = [r for r in rows if r["plan"] == plan.upper()]
    if status:
        rows = [r for r in rows if r["status"] == status]
    return rows


def payment_row(db: Session, p: Payment, user: Optional[User] = None, today: Optional[date] = None) -> dict:
    today = today or today_kh()
    user = user or db.get(User, p.user_id)
    if p.amount_cents <= 0 or p.status != "PAID":
        email = "none"  # gifts get no email, and a refunded payment needs none
    elif p.emailed_at:
        email = "sent"
    elif p.paid_at and (today - to_kh_date(p.paid_at)).days < PAYMENT_EMAIL_RETRY_DAYS:
        email = "retrying"  # the daily job will try again
    else:
        email = "failed"
    return {
        "id": p.id,
        "reference": payment_reference(p),
        "userId": p.user_id,
        "email": user.email if user else None,
        "name": (user.name or user.email.split("@")[0]) if user else None,
        "plan": p.plan,
        "planName": _plan_name(p.plan),
        "kind": p.kind,
        "amountCents": p.amount_cents,
        "gift": p.amount_cents == 0,
        "provider": p.provider,
        "online": p.provider != "ADMIN",
        "providerRef": p.provider_ref,
        "coversFrom": _day(p.covers_from),
        "coversTo": _day(p.covers_to),
        "note": p.note,
        "paidAt": _iso(p.paid_at),
        "emailStatus": email,
        "status": p.status,  # PAID or REFUNDED
        "refundedAt": _iso(p.refunded_at),
        "refundedBy": p.refunded_by,
        "refundNote": p.refund_note,
    }


def checkout_row(db: Session, c: Checkout, user: Optional[User] = None) -> dict:
    user = user or db.get(User, c.user_id)
    return {
        "id": c.id,
        "userId": c.user_id,
        "email": user.email if user else None,
        "name": (user.name or user.email.split("@")[0]) if user else None,
        "plan": c.plan,
        "planName": _plan_name(c.plan),
        "kind": c.kind,
        "amountCents": c.amount_cents,
        "status": c.status,
        "problem": c.problem,
        "provider": c.provider,
        "providerPaymentId": c.provider_payment_id,
        "handledNote": c.handled_note,
        "handledBy": c.handled_by,
        "handledAt": _iso(c.handled_at),
        "createdAt": _iso(c.created_at),
    }


def action_row(a: AdminAction) -> dict:
    return {
        "id": a.id,
        "admin": a.admin,
        "action": a.action,
        "userId": a.user_id,
        "userEmail": a.user_email,
        "summary": a.summary,
        "details": json.loads(a.details) if a.details else None,
        "createdAt": _iso(a.created_at),
    }


def checkouts_needing_review(db: Session) -> List[dict]:
    rows = db.query(Checkout).filter(Checkout.status == "NEEDS_REVIEW").order_by(Checkout.created_at.asc()).all()
    return [checkout_row(db, c) for c in rows]


def unsent_emails(db: Session, today: date) -> List[dict]:
    """Paid payments whose "payment received" email hasn't gone out (gifts get none)."""
    rows = (
        db.query(Payment)
        .filter(Payment.status == "PAID", Payment.amount_cents > 0, Payment.emailed_at.is_(None))
        .order_by(Payment.paid_at.desc())
        .all()
    )
    return [payment_row(db, p, today=today) for p in rows]


def overview(db: Session, today: Optional[date] = None) -> dict:
    today = today or today_kh()
    customers = all_customers(db, today)
    since = _start_of_month_utc(today)
    month_payments = (
        db.query(Payment).filter(Payment.status == "PAID", Payment.paid_at >= since, Payment.amount_cents > 0).all()
    )
    online = sum(p.amount_cents for p in month_payments if p.provider != "ADMIN")
    manual = sum(p.amount_cents for p in month_payments if p.provider == "ADMIN")
    ending = sorted((c for c in customers if c["status"] == "due_soon"), key=lambda c: c["renewsOn"])
    return {
        "today": today.isoformat(),
        "plans": {key: sum(1 for c in customers if c["plan"] == key) for key in PLANS},
        "customers": len(customers),
        "month": {
            "label": today.strftime("%B %Y"),
            "receivedCents": online + manual,
            "onlineCents": online,
            "manualCents": manual,
            "payments": len(month_payments),
            "signUps": db.query(func.count(User.id)).filter(User.created_at >= since).scalar() or 0,
            "receiptsScanned": db.query(func.count(Receipt.id)).filter(Receipt.created_at >= since).scalar() or 0,
        },
        "attention": {
            "review": checkouts_needing_review(db),
            "unsentEmails": unsent_emails(db, today),
            "endingSoon": ending,
        },
    }


def get_customer(db: Session, user_id: str) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise LookupError("No customer with that id.")
    return user


def _covering(payments: List[Payment], start: date, end: date, db: Session, user: User, today: date) -> List[dict]:
    """Payments that pay for any part of start..end, oldest first."""
    rows = [p for p in payments if p.status in ("PAID", "REFUNDED") and p.covers_from <= end and p.covers_to >= start]
    return [payment_row(db, p, user, today) for p in sorted(rows, key=lambda p: p.paid_at or datetime.min)]


def next_month_deal(sub: Subscription) -> Optional[dict]:
    """The deal for the next period, when that period is paid on Enterprise."""
    if not next_period_paid(sub) or renewal_plan(sub) != ENTERPRISE:
        return None
    if sub.next_receipt_limit is not None or sub.next_workspace_limit is not None:
        return _deal(sub.next_receipt_limit, sub.next_workspace_limit, sub.next_deal_price_cents)
    return _deal(sub.receipt_limit_override, sub.workspace_limit_override, sub.deal_price_cents)


def customer_detail(db: Session, user: User, today: Optional[date] = None) -> dict:
    """The customer, their plan as two cards (this month, next month), and the history."""
    today = today or today_kh()
    sub = get_subscription(db, user.id, today=today)
    current = plan_key(sub)
    owned = owned_workspaces(db, user.id)
    member_counts: Dict[str, int] = dict(
        db.query(WorkspaceMember.workspace_id, func.count(WorkspaceMember.id))
        .filter(WorkspaceMember.workspace_id.in_([w.id for w in owned] or [""]))
        .group_by(WorkspaceMember.workspace_id)
        .all()
    )
    payments = db.query(Payment).filter(Payment.user_id == user.id).order_by(Payment.paid_at.desc()).all()
    checkouts = (
        db.query(Checkout).filter(Checkout.user_id == user.id).order_by(Checkout.created_at.desc()).limit(20).all()
    )
    actions = (
        db.query(AdminAction).filter(AdminAction.user_id == user.id)
        .order_by(AdminAction.created_at.desc()).limit(50).all()
    )

    this_month = {
        "from": _day(sub.period_start),
        "to": _day(sub.period_end),
        "plan": current,
        "planName": _plan_name(current),
        "billingDay": sub.billing_day,
        "deal": _deal(sub.receipt_limit_override, sub.workspace_limit_override, sub.deal_price_cents)
        if current == ENTERPRISE else None,
        "payments": _covering(payments, sub.period_start, sub.period_end, db, user, today) if current != FREE else [],
        "receiptsUsed": scans_used(db, user.id, sub.period_start),
        "receiptLimit": receipt_limit(sub),
        "workspaceLimit": workspace_limit(sub),
        "userLimit": user_limit(sub),
        # Bigger plans they can move to now (from Free: any paid plan, starting today).
        "upgradeTo": [k for k in PAID_PLANS if plan_rank(k) > plan_rank(current)],
    }
    next_month = None
    if current != FREE:
        start, end = next_period(sub)
        paid = next_period_paid(sub)
        renewal = renewal_plan(sub)
        next_month = {
            "from": _day(start),
            "to": _day(end),
            "paid": paid,
            "plan": renewal if paid else None,
            "planName": _plan_name(renewal) if paid else None,
            "deal": next_month_deal(sub),
            "payments": _covering(payments, start, end, db, user, today) if paid else [],
        }

    return {
        "customer": customer_row(db, user, sub, len(owned), today),
        "today": today.isoformat(),
        "thisMonth": this_month,
        "nextMonth": next_month,
        "workspaces": [{
            "id": w.id,
            "name": w.name,
            "locked": bool(w.locked),
            "members": member_counts.get(w.id, 0),
            "pendingInvites": pending_invite_count(db, w.id),
            "receiptsThisPeriod": workspace_scans(db, w.id, sub.period_start),
            "createdAt": _iso(w.created_at),
        } for w in owned],
        "payments": [payment_row(db, p, user, today) for p in payments],
        "checkouts": [checkout_row(db, c, user) for c in checkouts],
        "actions": [action_row(a) for a in actions],
    }


def recent_payments(db: Session, limit: int = 200) -> List[dict]:
    today = today_kh()
    rows = db.query(Payment).order_by(Payment.paid_at.desc()).limit(limit).all()
    users = {u.id: u for u in db.query(User).filter(User.id.in_({p.user_id for p in rows} or {""})).all()}
    return [payment_row(db, p, users.get(p.user_id), today) for p in rows]


# ---------------------------------------------------------------------------
# What a payment would do (the sentence shown before recording it)
# ---------------------------------------------------------------------------

def _quote_for(sub: Subscription, plan: str, when: Optional[str], deal_price: Optional[int], today: date) -> PaymentQuote:
    """
    when: "now" (start a plan or upgrade), "next" (next month), or None (whatever the
    plan means today, as for the customer's own Pay button). Raises PaymentError.
    """
    plan = (plan or "").upper()
    current = plan_key(sub)
    if when == "next" and current == FREE:
        raise PaymentError("They're on Free, so there's no next month to pay: start a plan now instead.")
    if plan == ENTERPRISE and deal_price is None and current == ENTERPRISE and when != "now":
        deal_price = sub.deal_price_cents  # renewing Enterprise: the price agreed so far
    q = quote(sub, plan, today, deal_price_cents=deal_price, next_period_only=when == "next")
    if when == "now" and q.kind == "RENEWAL":
        raise PaymentError(f"{_plan_name(plan)} isn't bigger than {_plan_name(current)}: "
                           "the same or a smaller plan can only start next month.")
    return q


def preview(db: Session, user: User, plan: str, when: Optional[str], gift: bool, deal_price: Optional[int]) -> dict:
    """What recording this would do, without doing it."""
    today = today_kh()
    sub = get_subscription(db, user.id, today=today)
    q = _quote_for(sub, plan, when, deal_price, today)
    current = plan_key(sub)
    name = _plan_name(q.plan)
    if q.kind == "NEW":
        headline = (f"Starts {name} today: {format_day(q.covers_from)} – {format_day(q.covers_to)}. "
                    f"Their billing date becomes the {q.covers_from.day}{_suffix(q.covers_from.day)}.")
    elif q.kind == "UPGRADE":
        headline = f"{_plan_name(current)} → {name} now, until {format_day(q.covers_to)}."
    else:
        switch = "" if q.plan == current else f" They switch from {_plan_name(current)} to {name} on that day."
        headline = f"Pays for next month: {format_day(q.covers_from)} – {format_day(q.covers_to)}.{switch}"

    # How an upgrade's amount is worked out, line by line (the same sums as quote()).
    lines: List[str] = []
    if q.kind == "UPGRADE" and q.amount_cents is not None and not gift:
        old = sub.deal_price_cents if current == ENTERPRISE else price_cents(current)
        new = deal_price if q.plan == ENTERPRISE else price_cents(q.plan)
        days_left = (sub.period_end - today).days + 1
        total = period_days(sub.period_start, sub.period_end)
        this_part = _prorate(new - old, days_left, total)
        lines.append(f"This month ({days_left} of {total} days left): "
                     f"({_money(new)} − {_money(old)}) × {days_left}/{total} = {_money(this_part)}")
        if next_period_paid(sub):
            renewal = renewal_plan(sub)
            paid_for = (sub.next_deal_price_cents if renewal == ENTERPRISE else price_cents(renewal)) or 0
            lines.append(f"Next month (already paid {_money(paid_for)} on {_plan_name(renewal)}): "
                         f"{_money(new)} − {_money(paid_for)} = {_money(max(0, new - paid_for))}")
        if q.amount_cents == MIN_CHARGE_CENTS and this_part < MIN_CHARGE_CENTS:
            lines.append(f"An upgrade costs at least {_money(MIN_CHARGE_CENTS)}.")

    return {
        "kind": q.kind,
        "plan": q.plan,
        "planName": name,
        "amountCents": 0 if gift else q.amount_cents,
        "coversFrom": _day(q.covers_from),
        "coversTo": _day(q.covers_to),
        "headline": headline,
        "breakdown": lines,
    }


def _suffix(n: int) -> str:
    return "th" if 10 <= n % 100 <= 20 else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th")


# ---------------------------------------------------------------------------
# Changing (each one logged)
# ---------------------------------------------------------------------------

def plan_snapshot(sub: Subscription) -> dict:
    """The parts of a plan an admin can change, for the log's before / after."""
    return {
        "plan": plan_key(sub),
        "periodStart": _day(sub.period_start),
        "periodEnd": _day(sub.period_end),
        "paidUntil": _day(sub.paid_until),
        "nextPlan": sub.next_plan,
        "deal": _deal(sub.receipt_limit_override, sub.workspace_limit_override, sub.deal_price_cents),
        "nextDeal": _deal(sub.next_receipt_limit, sub.next_workspace_limit, sub.next_deal_price_cents),
    }


def log_action(db: Session, admin: str, action: str, user: Optional[User], summary: str, **details) -> AdminAction:
    entry = AdminAction(
        admin=admin, action=action, user_id=user.id if user else None, user_email=user.email if user else None,
        summary=summary[:500], details=json.dumps(details, default=str) if details else None,
    )
    db.add(entry)
    db.commit()
    return entry


def _check_number(value: Optional[int], what: str) -> int:
    if not isinstance(value, int) or isinstance(value, bool) or not 1 <= value <= MAX_DEAL_NUMBER:
        raise AdminError(f"{what} must be a whole number from 1 to {MAX_DEAL_NUMBER:,}.")
    return value


def admin_record_payment(
    db: Session, admin: str, user: User, plan: str, *, when: Optional[str] = None, gift: bool = False,
    deal_price: Optional[int] = None, receipts: Optional[int] = None, workspaces: Optional[int] = None,
    reference: Optional[str] = None, note: Optional[str] = None,
) -> Payment:
    """
    A payment that arrived outside the app (cash, bank transfer), or a free month (gift).
      when      "now" (start a plan / upgrade), "next" (next month), None (as the plan means)
      Smart and Growth cost their listed price. Enterprise needs the monthly price agreed
      (not for a gift) and the deal: receipts each month and workspaces.
    Raises PaymentError (or AdminError) with the reason when it can't be taken.
    """
    plan = (plan or "").upper()
    if when not in (None, "now", "next"):
        raise AdminError("Choose now or next month.")
    if plan == ENTERPRISE:
        if deal_price is not None and not 0 < deal_price <= MAX_AMOUNT_CENTS:
            raise AdminError("The monthly price must be more than $0 and at most $100,000.")
        deal = None
        if receipts is not None or workspaces is not None:
            deal = (_check_number(receipts, "Receipts each month"), _check_number(workspaces, "Workspaces"))
        if deal_price is None and not gift:
            sub = get_subscription(db, user.id)
            renewing = when != "now" and plan_key(sub) == ENTERPRISE and sub.deal_price_cents is not None
            if not renewing:
                raise AdminError("Write the monthly price agreed for Enterprise.")
    else:
        if deal_price is not None or receipts is not None or workspaces is not None:
            raise AdminError(f"{_plan_name(plan)} has a fixed price and limits; only Enterprise has a deal.")
        deal = None

    reference = (reference or "").strip()[:100] or None
    if reference:
        existing = db.query(Payment).filter(Payment.provider_ref == reference).first()
        if existing:
            raise PaymentError(f"A payment with the reference {reference!r} is already recorded "
                               f"({payment_reference(existing)}).")
    note = (note or "").strip()[:300] or None

    sub = get_subscription(db, user.id)
    before = plan_snapshot(sub)
    _quote_for(sub, plan, when, deal_price, today_kh())  # refuses "now" for a smaller plan, "next" on Free
    payment = record_payment(
        db, sub, plan, amount_cents=0 if gift else None, provider="ADMIN", provider_ref=reference,
        note=note or ("Free month (gift)" if gift else None), deal_price_cents=deal_price, deal=deal,
        next_period_only=when == "next",
    )
    what = "Gave" if gift else f"Recorded {_money(payment.amount_cents)} for"
    kind = {"NEW": "started today", "UPGRADE": "upgrade now", "RENEWAL": "next month"}[payment.kind]
    summary = (f"{what} {_plan_name(payment.plan)} ({kind}{', free' if gift else ''}), "
               f"{format_day(payment.covers_from)} to {format_day(payment.covers_to)}")
    if payment.plan == ENTERPRISE:
        after_deal = plan_snapshot(sub)["nextDeal" if payment.kind == "RENEWAL" else "deal"]
        if after_deal:
            summary += f"; deal: {_deal_text(after_deal['receipts'], after_deal['workspaces'])}"
    log_action(db, admin, "PAYMENT", user, summary, payment=payment_reference(payment), reference=reference,
               note=note, gift=gift, before=before, after=plan_snapshot(sub))
    return payment


def admin_edit_deal(db: Session, admin: str, user: User, which: str, receipts: int, workspaces: int) -> bool:
    """
    Changes an Enterprise deal's numbers (not its price: that's money already agreed).
      which "this": this month, now. A deal already paid for next month stays as it was.
      which "next": next month's, when next month is paid on Enterprise.
    Returns whether anything changed.
    """
    receipts = _check_number(receipts, "Receipts each month")
    workspaces = _check_number(workspaces, "Workspaces")
    sub = get_subscription(db, user.id)
    before = plan_snapshot(sub)

    if which == "this":
        if plan_key(sub) != ENTERPRISE:
            raise AdminError("Only Enterprise has a deal. Smart and Growth always get their listed limits.")
        if (sub.receipt_limit_override, sub.workspace_limit_override) == (receipts, workspaces):
            return False
        # Next month's deal, if paid and still following this one, keeps the old numbers.
        upcoming = next_month_deal(sub)
        if upcoming and sub.next_receipt_limit is None and sub.next_workspace_limit is None:
            sub.next_receipt_limit, sub.next_workspace_limit = upcoming["receipts"], upcoming["workspaces"]
            sub.next_deal_price_cents = upcoming["priceCents"]
        sub.receipt_limit_override, sub.workspace_limit_override = receipts, workspaces
        sync_workspace_locks(db, sub)
        label = "This month's deal"
    elif which == "next":
        upcoming = next_month_deal(sub)
        if upcoming is None:
            raise AdminError("Next month isn't paid on Enterprise, so it has no deal to change.")
        if (upcoming["receipts"], upcoming["workspaces"]) == (receipts, workspaces):
            return False
        sub.next_receipt_limit, sub.next_workspace_limit = receipts, workspaces
        sub.next_deal_price_cents = upcoming["priceCents"]
        label = "Next month's deal"
    else:
        raise AdminError("Choose this month's deal or next month's.")
    sub.updated_at = datetime.utcnow()
    db.commit()
    log_action(db, admin, "DEAL", user, f"{label} is now {_deal_text(receipts, workspaces)}",
               before=before, after=plan_snapshot(sub))
    return True


def admin_end_plan(db: Session, admin: str, user: User, reason: str) -> str:
    """
    Ends a paid plan today: Free from now, a paid next month cancelled too, the deal gone.
    No money moves here: refund outside the app first. The reason is kept in the log.
    """
    reason = (reason or "").strip()
    if len(reason) < 3:
        raise AdminError("Write why, e.g. \"refunded $20 via ABA, customer asked to stop\".")
    sub = get_subscription(db, user.id)
    if plan_key(sub) == FREE:
        raise AdminError("They're already on Free.")
    before = plan_snapshot(sub)
    old = _plan_name(plan_key(sub))
    set_plan_now(db, sub, FREE)  # also ends the deal and any paid next month, and locks extra workspaces
    clear_deal(sub)
    db.commit()
    log_action(db, admin, "END_PLAN", user, f"Ended {old} today: {reason[:200]}", reason=reason[:500],
               before=before, after=plan_snapshot(sub))
    return f"{old} ended. They're on Free now."


def admin_resend_email(db: Session, admin: str, payment: Payment) -> None:
    if payment.status != "PAID" or payment.amount_cents <= 0:
        raise AdminError("Only paid payments get a payment email (gifts don't).")
    if payment.emailed_at is not None:
        raise AdminError("That payment's email was already sent.")
    if not send_payment_email(db, payment):
        raise AdminError("Couldn't send it. Check the email settings (RESEND_API_KEY, EMAIL_FROM, APP_URL) "
                         "and the customer's address, then try again.")
    user = db.get(User, payment.user_id)
    log_action(db, admin, "RESEND_EMAIL", user, f"Sent the payment email for {payment_reference(payment)}",
               payment=payment_reference(payment))


def admin_handle_checkout(db: Session, admin: str, checkout: Checkout, note: str) -> None:
    """
    A NEEDS_REVIEW checkout sorted out by hand (refunded, or paid again correctly). The note
    says what was done; nothing is applied to the plan here.
    """
    if checkout.status != "NEEDS_REVIEW":
        raise AdminError(f"That payment is {checkout.status.lower().replace('_', ' ')}, not waiting for review.")
    note = (note or "").strip()
    if len(note) < 3:
        raise AdminError("Write what you did, e.g. \"refunded $20 via ABA on 19 Nov\".")
    checkout.status = "RESOLVED"
    checkout.handled_note = note[:500]
    checkout.handled_by = admin
    checkout.handled_at = checkout.updated_at = datetime.utcnow()
    db.commit()
    user = db.get(User, checkout.user_id)
    log_action(db, admin, "CHECKOUT_HANDLED", user,
               f"Marked a {_money(checkout.amount_cents)} online payment as handled: {note[:200]}",
               checkout=checkout.id, providerPaymentId=checkout.provider_payment_id, problem=checkout.problem,
               note=note[:500])


def find_payment(db: Session, ref: str) -> Optional[Payment]:
    """A payment by its id or its reference (KMN-1A2B3C4D, as in emails and the admin page)."""
    ref = (ref or "").strip()
    payment = db.get(Payment, ref)
    if payment or not ref.upper().startswith("KMN-") or len(ref) != 12:
        return payment
    matches = db.query(Payment).filter(Payment.id.like(f"{ref[4:].lower()}%")).all()
    return matches[0] if len(matches) == 1 else None


def admin_refund_payment(db: Session, admin: str, payment: Payment, note: str) -> None:
    """
    The money of this payment was sent back (outside the app: CutLuy, bank). It stays in the
    history, marked refunded, and stops counting as money received. The plan isn't changed:
    end it separately if they should lose it too.
    """
    if payment.status == "REFUNDED":
        raise AdminError("That payment is already marked as refunded.")
    if payment.status != "PAID":
        raise AdminError("Only a paid payment can be marked as refunded.")
    if payment.amount_cents <= 0:
        raise AdminError("A free month has no money to refund.")
    note = (note or "").strip()
    if len(note) < 3:
        raise AdminError("Write how it was refunded, e.g. \"sent back via ABA, ref 8812\".")
    payment.status = "REFUNDED"
    payment.refunded_at = datetime.utcnow()
    payment.refunded_by = admin
    payment.refund_note = note[:300]
    db.commit()
    user = db.get(User, payment.user_id)
    log_action(db, admin, "REFUND", user,
               f"Marked {payment_reference(payment)} ({_money(payment.amount_cents)}, {_plan_name(payment.plan)}) "
               f"as refunded: {note[:200]}", payment=payment_reference(payment), note=note[:300])
