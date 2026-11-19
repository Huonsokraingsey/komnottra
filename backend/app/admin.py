"""
Admin commands for plans and payments, run on the server. A plan belongs to the
account that owns the workspaces, so commands take that owner's email (or the name or
id of one of their workspaces). The admin page (/admin, for ADMIN_EMAILS) does the same
with buttons; both follow the same rules and write to the same log ("terminal" here).

  docker compose exec backend python -m app.admin list
  docker compose exec backend python -m app.admin quote owner@company.com GROWTH
  docker compose exec backend python -m app.admin pay owner@company.com GROWTH --ref ABA-123
  docker compose exec backend python -m app.admin pay owner@company.com SMART --gift
  docker compose exec backend python -m app.admin pay owner@company.com ENTERPRISE --amount 250 --receipts 2000 --workspaces 15
  docker compose exec backend python -m app.admin set-deal owner@company.com 3000 20 [--next]
  docker compose exec backend python -m app.admin end-plan owner@company.com --reason "refunded via ABA"
  docker compose exec backend python -m app.admin refund KMN-1A2B3C4D --note "sent back via ABA, ref 8812"
  docker compose exec backend python -m app.admin payments owner@company.com
  docker compose exec backend python -m app.admin checkouts [owner@company.com]
  docker compose exec backend python -m app.admin resolve-checkout CHECKOUT_ID --note "refunded via ABA"

pay: records a payment received outside the app, by the same rules as paying online. On
  Free the plan starts today (today becomes the billing day); a bigger plan upgrades now
  for the difference by the day; the same or a cheaper plan pays for next month.
  --next: a bigger plan from next month instead. --gift: a free month ($0, no email).
  Smart and Growth cost their listed price. Enterprise needs the deal: --amount (the
  monthly price, in USD; not for a gift), --receipts (each month) and --workspaces;
  renewing Enterprise unchanged needs none of them. --ref: e.g. the bank reference.
quote: shows what `pay` would do and cost, without doing it (--next and --amount as for pay).
set-deal: changes an Enterprise deal's receipts each month and workspaces, now (or next
  month's, with --next). The price stays: it's what was agreed and paid.
end-plan: ends a paid plan today (to Free; a paid next month and the deal end too). No
  money moves: refund outside the app first. --reason is required and kept in the log.
refund: after sending a payment's money back (outside the app), marks it refunded: it stays
  in the history but no longer counts as money received. The plan isn't changed (end-plan
  does that). Takes the payment's KMN- reference (see `payments`); --note is required.
checkouts: online payments started in the app (QR shown), newest first; without an email,
  everyone's. NEEDS_REVIEW = the money arrived but couldn't be applied as quoted: sort it
  out (refund it, or `pay … --ref <provider id>`), then `resolve-checkout` with a --note.
"""
import sys
from decimal import Decimal, InvalidOperation
from typing import List, Optional

from app.core.billing_dates import today_kh
from app.core.plans import ENTERPRISE, plan_key, plan_name, receipt_limit, user_limit, workspace_limit
from app.database import SessionLocal
from app.models.entities import Checkout, Subscription, User, Workspace
from app.services.admin import (
    TERMINAL, AdminError, admin_edit_deal, admin_end_plan, admin_handle_checkout, admin_record_payment,
    admin_refund_payment, find_payment, next_month_deal, preview,
)
from app.services.billing import PaymentError, billing_status, renewal_plan, renews_on
from app.services.payments import payment_history, payment_reference
from app.services.subscriptions import get_subscription, owned_workspaces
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
        line = f"{user.email}  [{sub.plan}]  {_summary(db, user, sub)}"
        if plan_key(sub) == ENTERPRISE and sub.deal_price_cents is not None:
            line += f"  (deal {_money(sub.deal_price_cents)} a month)"
        upcoming = next_month_deal(sub)
        if upcoming:
            line += f"  (next month: {upcoming['receipts']} receipts, {upcoming['workspaces']} workspaces)"
        print(line)
        print(f"    billing: {_billing_line(sub)}")
        for w in owned_workspaces(db, user.id):
            state = "LOCKED" if w.locked else "active"
            users = f"{seats_used(db, w.id)}/{_fmt(user_limit(sub))}"
            print(f"    {w.id}  {w.name[:30]:30}  {state:6}  receipts {workspace_scans(db, w.id, sub.period_start):>5}  users {users}")


def _parse_amount(value: Optional[str]) -> Optional[int]:
    if value is None:
        return None
    try:
        cents = Decimal(value.lstrip("$").replace(",", "")) * 100
    except InvalidOperation:
        sys.exit("Give the amount in USD, e.g. --amount 250 or --amount 12.50")
    if cents <= 0 or cents != cents.to_integral_value():
        sys.exit("The amount must be more than zero, with at most 2 decimals.")
    return int(cents)


def _whole(value: Optional[str], what: str) -> Optional[int]:
    if value is None:
        return None
    try:
        return int(value.replace(",", ""))
    except ValueError:
        sys.exit(f"{what} must be a whole number.")


def cmd_quote(db, ref: str, plan: str, opts: dict) -> None:
    user = _find_owner(db, ref)
    try:
        p = preview(db, user, plan, "next" if opts["next"] else None, False, _parse_amount(opts["amount"]))
    except (PaymentError, AdminError) as exc:
        sys.exit(str(exc))
    print(f"{user.email}: {p['kind']} {p['plan']}, {_money(p['amountCents'])}, covers {p['coversFrom']} to {p['coversTo']}")
    print(f"  {p['headline']}")
    for line in p["breakdown"]:
        print(f"  {line}")


def cmd_pay(db, ref: str, plan: str, opts: dict) -> None:
    user = _find_owner(db, ref)
    try:
        payment = admin_record_payment(
            db, TERMINAL, user, plan, when="next" if opts["next"] else None, gift=opts["gift"],
            deal_price=_parse_amount(opts["amount"]), receipts=_whole(opts["receipts"], "--receipts"),
            workspaces=_whole(opts["workspaces"], "--workspaces"), reference=opts["ref"], note=opts["note"],
        )
    except (PaymentError, AdminError) as exc:
        sys.exit(str(exc))
    sub = get_subscription(db, user.id)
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
        if p.status == "REFUNDED":
            emailed += f"  REFUNDED ({p.refund_note})"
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


def cmd_resolve_checkout(db, checkout_id: str, note: Optional[str]) -> None:
    c = db.get(Checkout, checkout_id)
    if c is None:
        sys.exit("No checkout with that id. Run `checkouts`.")
    try:
        admin_handle_checkout(db, TERMINAL, c, note or "")
    except AdminError as exc:
        sys.exit(f"{exc} Add it with --note \"...\".")
    print(f"{checkout_id}: marked RESOLVED.")


def cmd_set_deal(db, ref: str, receipts: str, workspaces: str, nxt: bool) -> None:
    user = _find_owner(db, ref)
    try:
        changed = admin_edit_deal(db, TERMINAL, user, "next" if nxt else "this",
                                  _whole(receipts, "Receipts"), _whole(workspaces, "Workspaces"))
    except AdminError as exc:
        sys.exit(str(exc))
    sub = get_subscription(db, user.id)
    print(f"{user.email}: {'deal changed' if changed else 'nothing changed'}. Now {_summary(db, user, sub)}")


def cmd_end_plan(db, ref: str, reason: Optional[str]) -> None:
    user = _find_owner(db, ref)
    try:
        message = admin_end_plan(db, TERMINAL, user, reason or "")
    except AdminError as exc:
        sys.exit(str(exc))
    print(f"{user.email}: {message}")


def cmd_refund(db, ref: str, note: Optional[str]) -> None:
    payment = find_payment(db, ref)
    if payment is None:
        sys.exit("No payment with that reference. Run `payments EMAIL` to see them.")
    try:
        admin_refund_payment(db, TERMINAL, payment, note or "")
    except AdminError as exc:
        sys.exit(f"{exc} (--note \"...\")" if "Write how" in str(exc) else str(exc))
    print(f"{payment_reference(payment)}: marked refunded ({_money(payment.amount_cents)}). The plan is unchanged.")


def _take_flag(args: List[str], name: str) -> bool:
    """Removes `--name` from args and returns whether it was there."""
    if name not in args:
        return False
    args.remove(name)
    return True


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
    opts = {name: _take_option(args, f"--{name}") for name in ("amount", "receipts", "workspaces", "ref", "note", "reason")}
    opts.update({name: _take_flag(args, f"--{name}") for name in ("next", "gift")})
    db = SessionLocal()
    try:
        cmd = args[0]
        if cmd == "list" and len(args) == 1:
            cmd_list(db)
        elif cmd == "quote" and len(args) == 3:
            cmd_quote(db, args[1], args[2], opts)
        elif cmd == "pay" and len(args) == 3:
            cmd_pay(db, args[1], args[2], opts)
        elif cmd == "payments" and len(args) == 2:
            cmd_payments(db, args[1])
        elif cmd == "checkouts" and len(args) in (1, 2):
            cmd_checkouts(db, args[1] if len(args) == 2 else None)
        elif cmd == "resolve-checkout" and len(args) == 2:
            cmd_resolve_checkout(db, args[1], opts["note"])
        elif cmd == "set-deal" and len(args) == 4:
            cmd_set_deal(db, args[1], args[2], args[3], opts["next"])
        elif cmd == "end-plan" and len(args) == 2:
            cmd_end_plan(db, args[1], opts["reason"])
        elif cmd == "refund" and len(args) == 2:
            cmd_refund(db, args[1], opts["note"])
        else:
            print(__doc__)
            sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    main(sys.argv)
