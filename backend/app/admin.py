"""
Admin commands for plans and payments, run on the server. A plan belongs to the
account that owns the workspaces, so commands take that owner's email (or the name or
id of one of their workspaces).

  docker compose exec backend python -m app.admin list
  docker compose exec backend python -m app.admin quote owner@company.com GROWTH
  docker compose exec backend python -m app.admin pay owner@company.com GROWTH
  docker compose exec backend python -m app.admin pay owner@company.com ENTERPRISE --amount 250
  docker compose exec backend python -m app.admin payments owner@company.com
  docker compose exec backend python -m app.admin checkouts [owner@company.com]
  docker compose exec backend python -m app.admin resolve-checkout CHECKOUT_ID
  docker compose exec backend python -m app.admin set-plan owner@company.com SMART
  docker compose exec backend python -m app.admin set-receipts owner@company.com 5000
  docker compose exec backend python -m app.admin set-workspaces owner@company.com 10

pay: records a payment, exactly as the payment provider will. On Free, the plan starts
  today (today becomes the billing day). A bigger plan upgrades now for the difference
  by the day. The same or a cheaper plan pays for the next period. --amount (in USD)
  overrides the price: required for Enterprise, 0 for a gift. --ref sets a reference.
quote: shows what `pay` would do and cost, without doing it.
checkouts: online payments started in the app (QR shown), newest first; without an email,
  everyone's. NEEDS_REVIEW = the money arrived but couldn't be applied as quoted: sort it
  out by hand (e.g. `pay … --amount X --ref <provider id>`), then `resolve-checkout`.
set-plan: puts the account on a plan now for the rest of this period, with no payment
  (corrections). It still has to be paid for after that, or it goes to Free.
set-receipts / set-workspaces: a custom number for this customer (deals, Enterprise);
  `none` goes back to the plan's own number.
"""
import sys
from decimal import Decimal, InvalidOperation
from typing import List, Optional

from app.core.billing_dates import today_kh
from app.core.plans import plan_name, receipt_limit, user_limit, workspace_limit
from app.database import SessionLocal
from app.models.entities import Checkout, Subscription, User, Workspace
from app.services.billing import PaymentError, billing_status, quote, renewal_plan, renews_on
from app.services.payments import payment_history, payment_reference, record_payment
from app.services.subscriptions import get_subscription, owned_workspaces, set_plan_now, sync_workspace_locks
from app.services.usage import scans_used, seats_used, workspace_scans


def _fmt(limit) -> str:
    return "unlimited" if limit is None else str(limit)


def _money(cents: Optional[int]) -> str:
    return "custom" if cents is None else f"${cents / 100:,.2f}"


def _find_owner(db, ref: str) -> User:
    """An owner by email, or the owner of a workspace given by name or id."""
    user = db.query(User).filter(User.email == ref.lower().strip()).first()
    if user:
        return user
    matches = db.query(Workspace).filter((Workspace.id == ref) | (Workspace.name == ref)).all()
    if not matches:
        sys.exit(f"No account with the email {ref!r}, and no workspace with that name or id. Run `list`.")
    owners = {w.owner_id for w in matches}
    if len(owners) > 1:
        sys.exit(f"{len(matches)} workspaces named {ref!r} belong to different owners. Use the owner's email.")
    return db.get(User, owners.pop())


def _summary(db, user: User, sub: Subscription) -> str:
    owned = owned_workspaces(db, user.id)
    return (
        f"{plan_name(sub)}: receipts {scans_used(db, user.id, sub.period_start)}/{_fmt(receipt_limit(sub))} this period, "
        f"workspaces {len(owned)}/{_fmt(workspace_limit(sub))}"
    )


def _billing_line(sub: Subscription) -> str:
    status = billing_status(sub, today_kh())
    line = f"{status}, period {sub.period_start} to {sub.period_end}"
    if sub.paid_until:
        line += f", paid until {sub.paid_until}"
    if sub.next_plan:
        line += f", {sub.next_plan} from {renews_on(sub)}"
    if status == "due_soon":
        line += f", renews {renews_on(sub)} as {renewal_plan(sub)}"
    return line


def cmd_list(db) -> None:
    owner_ids = {row[0] for row in db.query(Workspace.owner_id).distinct().all()}
    owner_ids |= {row[0] for row in db.query(Subscription.user_id).all()}
    if not owner_ids:
        print("No accounts with workspaces or plans yet.")
        return
    owners = db.query(User).filter(User.id.in_(owner_ids)).order_by(User.email).all()
    for user in owners:
        sub = get_subscription(db, user.id)
        custom = []
        if sub.receipt_limit_override is not None:
            custom.append("custom receipts")
        if sub.workspace_limit_override is not None:
            custom.append("custom workspaces")
        line = f"{user.email}  [{sub.plan}]  {_summary(db, user, sub)}"
        if custom:
            line += f"  ({', '.join(custom)})"
        print(line)
        print(f"    billing: {_billing_line(sub)}")
        for w in owned_workspaces(db, user.id):
            state = "LOCKED" if w.locked else "active"
            users = f"{seats_used(db, w.id)}/{_fmt(user_limit(sub))}"
            print(f"    {w.id}  {w.name[:30]:30}  {state:6}  receipts {workspace_scans(db, w.id, sub.period_start):>5}  users {users}")


def _parse_amount(value: str) -> int:
    try:
        cents = Decimal(value.lstrip("$")) * 100
    except InvalidOperation:
        sys.exit("Give the amount in USD, e.g. --amount 30 or --amount 12.50")
    if cents < 0 or cents != cents.to_integral_value():
        sys.exit("The amount must be zero or more, with at most 2 decimals.")
    return int(cents)


def cmd_quote(db, ref: str, plan: str) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    try:
        q = quote(sub, plan, today_kh())
    except PaymentError as exc:
        sys.exit(str(exc))
    print(f"{user.email}: {q.kind} {q.plan}, {_money(q.amount_cents)}, covers {q.covers_from} to {q.covers_to}")
    print(f"  {q.note}")


def cmd_pay(db, ref: str, plan: str, amount: Optional[str], provider_ref: Optional[str]) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    try:
        payment = record_payment(
            db, sub, plan,
            amount_cents=_parse_amount(amount) if amount is not None else None,
            provider_ref=provider_ref,
        )
    except PaymentError as exc:
        sys.exit(str(exc))
    print(f"{user.email}: recorded {payment.kind} {payment.plan} {_money(payment.amount_cents)}, "
          f"covers {payment.covers_from} to {payment.covers_to}  ({payment_reference(payment)})")
    if payment.amount_cents > 0:
        print("  payment email: " + ("sent" if payment.emailed_at else
                                     "not sent (email off or failed); the daily job tries again"))
    print(f"  now {_summary(db, user, sub)}")
    print(f"  billing: {_billing_line(sub)}")


def cmd_payments(db, ref: str) -> None:
    user = _find_owner(db, ref)
    rows = payment_history(db, user.id)
    if not rows:
        print(f"{user.email}: no payments yet.")
        return
    for p in rows:
        when = p.paid_at.strftime("%Y-%m-%d %H:%M") if p.paid_at else "-"
        emailed = "emailed" if p.emailed_at else ("-" if p.amount_cents <= 0 else "not emailed")
        print(f"{when} UTC  {payment_reference(p)}  {p.kind:8} {p.plan:10} {_money(p.amount_cents):>10}  "
              f"{p.covers_from} to {p.covers_to}  {emailed}  {p.provider}{' ' + p.provider_ref if p.provider_ref else ''}")


def cmd_checkouts(db, ref: Optional[str]) -> None:
    query = db.query(Checkout)
    if ref:
        query = query.filter(Checkout.user_id == _find_owner(db, ref).id)
    rows = query.order_by(Checkout.created_at.desc()).limit(50).all()
    review = [c for c in rows if c.status == "NEEDS_REVIEW"]
    if review:
        print(f"{len(review)} need review:")
    for c in sorted(rows, key=lambda c: c.status != "NEEDS_REVIEW"):
        user = db.get(User, c.user_id)
        when = c.created_at.strftime("%Y-%m-%d %H:%M") if c.created_at else "-"
        print(f"{when} UTC  {c.id}  {user.email if user else c.user_id}  {c.kind:8} {c.plan:10} "
              f"{_money(c.amount_cents):>8}  {c.status:12} {c.provider} {c.provider_payment_id or '-'}"
              + (f"\n    problem: {c.problem}" if c.problem else ""))
    if not rows:
        print("No checkouts.")


def cmd_resolve_checkout(db, checkout_id: str) -> None:
    c = db.get(Checkout, checkout_id)
    if c is None:
        sys.exit("No checkout with that id. Run `checkouts`.")
    if c.status != "NEEDS_REVIEW":
        sys.exit(f"That checkout is {c.status}, not NEEDS_REVIEW.")
    c.status = "RESOLVED"
    db.commit()
    print(f"{checkout_id}: marked RESOLVED.")


def cmd_set_plan(db, ref: str, plan: str) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    try:
        message = set_plan_now(db, sub, plan)
    except ValueError as exc:
        sys.exit(str(exc))
    print(f"{user.email}: {message}")
    print(f"  now {_summary(db, user, sub)}")


def _parse_override(value: str) -> Optional[int]:
    if value.lower() in ("none", "off", "clear"):
        return None
    try:
        n = int(value)
    except ValueError:
        sys.exit("Give a whole number, or `none` to go back to the plan's own number.")
    if n < 0:
        sys.exit("The number can't be negative.")
    return n


def cmd_set_receipts(db, ref: str, value: str) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    sub.receipt_limit_override = _parse_override(value)
    db.commit()
    print(f"{user.email}: receipts are now {_fmt(receipt_limit(sub))} per billing period, shared by their workspaces")


def cmd_set_workspaces(db, ref: str, value: str) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    sub.workspace_limit_override = _parse_override(value)
    sync_workspace_locks(db, sub)
    db.commit()
    print(f"{user.email}: {_summary(db, user, sub)}")


def _take_option(args: List[str], name: str) -> Optional[str]:
    """Removes `--name value` from args and returns value (None when absent)."""
    if name not in args:
        return None
    i = args.index(name)
    if i + 1 >= len(args):
        sys.exit(f"{name} needs a value.")
    value = args[i + 1]
    del args[i:i + 2]
    return value


def main(argv) -> None:
    args = list(argv[1:])
    if not args or args[0] in ("-h", "--help", "help"):
        print(__doc__)
        return
    amount = _take_option(args, "--amount")
    provider_ref = _take_option(args, "--ref")
    db = SessionLocal()
    try:
        cmd = args[0]
        if cmd == "list" and len(args) == 1:
            cmd_list(db)
        elif cmd == "quote" and len(args) == 3:
            cmd_quote(db, args[1], args[2])
        elif cmd == "pay" and len(args) == 3:
            cmd_pay(db, args[1], args[2], amount, provider_ref)
        elif cmd == "payments" and len(args) == 2:
            cmd_payments(db, args[1])
        elif cmd == "checkouts" and len(args) in (1, 2):
            cmd_checkouts(db, args[1] if len(args) == 2 else None)
        elif cmd == "resolve-checkout" and len(args) == 2:
            cmd_resolve_checkout(db, args[1])
        elif cmd == "set-plan" and len(args) == 3:
            cmd_set_plan(db, args[1], args[2])
        elif cmd == "set-receipts" and len(args) == 3:
            cmd_set_receipts(db, args[1], args[2])
        elif cmd == "set-workspaces" and len(args) == 3:
            cmd_set_workspaces(db, args[1], args[2])
        else:
            print(__doc__)
            sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    main(sys.argv)
