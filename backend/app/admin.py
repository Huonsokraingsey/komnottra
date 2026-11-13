"""
Admin commands for plans, run on the server until payments exist. A plan belongs to
the account that owns the workspaces, so commands take that owner's email (or the
name or id of one of their workspaces).

  docker compose exec backend python -m app.admin list
  docker compose exec backend python -m app.admin set-plan owner@company.com GROWTH
  docker compose exec backend python -m app.admin set-plan owner@company.com SMART --now
  docker compose exec backend python -m app.admin set-receipts owner@company.com 5000
  docker compose exec backend python -m app.admin set-receipts owner@company.com none
  docker compose exec backend python -m app.admin set-workspaces owner@company.com 10

set-plan: upgrades start now; downgrades start on the 1st of next month (add --now to
apply at once). Setting the plan they're already on cancels a scheduled change.
set-receipts / set-workspaces: a custom number for this customer (deals, Enterprise);
`none` goes back to the plan's own number.
"""
import sys
from typing import Optional

from app.core.plans import plan_key, plan_name, receipt_limit, user_limit, workspace_limit
from app.database import SessionLocal
from app.models.entities import Subscription, User, Workspace
from app.services.subscriptions import change_plan, get_subscription, owned_workspaces, sync_workspace_locks
from app.services.usage import scans_used, seats_used, workspace_scans


def _fmt(limit) -> str:
    return "unlimited" if limit is None else str(limit)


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
        f"{plan_name(sub)}: receipts {scans_used(db, user.id)}/{_fmt(receipt_limit(sub))} this month, "
        f"workspaces {len(owned)}/{_fmt(workspace_limit(sub))}"
    )


def cmd_list(db) -> None:
    owner_ids = [row[0] for row in db.query(Workspace.owner_id).distinct().all()]
    if not owner_ids:
        print("No workspaces yet.")
        return
    owners = db.query(User).filter(User.id.in_(owner_ids)).order_by(User.email).all()
    for user in owners:
        sub = get_subscription(db, user.id)
        custom = []
        if sub.receipt_limit_override is not None:
            custom.append("custom receipts")
        if sub.workspace_limit_override is not None:
            custom.append("custom workspaces")
        line = f"{user.email}  [{plan_key(sub)}]  {_summary(db, user, sub)}"
        if custom:
            line += f"  ({', '.join(custom)})"
        if sub.scheduled_plan:
            line += f"  -> {sub.scheduled_plan} on {sub.scheduled_for}"
        print(line)
        for w in owned_workspaces(db, user.id):
            state = "LOCKED" if w.locked else "active"
            users = f"{seats_used(db, w.id)}/{_fmt(user_limit(sub))}"
            print(f"    {w.id}  {w.name[:30]:30}  {state:6}  receipts {workspace_scans(db, w.id):>5}  users {users}")


def cmd_set_plan(db, ref: str, plan: str, now: bool) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    try:
        message = change_plan(db, sub, plan, now=now)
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
    print(f"{user.email}: receipts are now {_fmt(receipt_limit(sub))}/month, shared by their workspaces")


def cmd_set_workspaces(db, ref: str, value: str) -> None:
    user = _find_owner(db, ref)
    sub = get_subscription(db, user.id)
    sub.workspace_limit_override = _parse_override(value)
    sync_workspace_locks(db, sub)
    db.commit()
    print(f"{user.email}: {_summary(db, user, sub)}")


def main(argv) -> None:
    args = [a for a in argv[1:] if a != "--now"]
    now = "--now" in argv[1:]
    if not args or args[0] in ("-h", "--help", "help"):
        print(__doc__)
        return
    db = SessionLocal()
    try:
        cmd = args[0]
        if cmd == "list" and len(args) == 1:
            cmd_list(db)
        elif cmd == "set-plan" and len(args) == 3:
            cmd_set_plan(db, args[1], args[2], now)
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
