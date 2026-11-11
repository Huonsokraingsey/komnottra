"""
Admin commands for plans, run on the server until payments exist:

  docker compose exec backend python -m app.admin list
  docker compose exec backend python -m app.admin set-plan "Mekong Coffee" SMART
  docker compose exec backend python -m app.admin set-limit "Mekong Coffee" 5000
  docker compose exec backend python -m app.admin set-limit "Mekong Coffee" none

A workspace can be given by its exact name or its id.
"""
import sys

from app.core.plans import PLANS, plan_key, receipt_limit, user_limit
from app.database import SessionLocal
from app.models.entities import Workspace
from app.services.usage import scans_used, seats_used


def _fmt(limit) -> str:
    return "unlimited" if limit is None else str(limit)


def _find(db, ref: str) -> Workspace:
    matches = db.query(Workspace).filter((Workspace.id == ref) | (Workspace.name == ref)).all()
    if not matches:
        sys.exit(f"No workspace with the id or name {ref!r}. Run `list` to see them.")
    if len(matches) > 1:
        ids = ", ".join(w.id for w in matches)
        sys.exit(f"{len(matches)} workspaces are named {ref!r}. Use the id instead: {ids}")
    return matches[0]


def cmd_list(db) -> None:
    rows = db.query(Workspace).order_by(Workspace.created_at).all()
    if not rows:
        print("No workspaces yet.")
        return
    print(f"{'ID':36}  {'NAME':28}  {'PLAN':10}  {'RECEIPTS':>14}  {'USERS':>9}")
    for w in rows:
        receipts = f"{scans_used(db, w.id)}/{_fmt(receipt_limit(w))}"
        users = f"{seats_used(db, w.id)}/{_fmt(user_limit(w))}"
        custom = " (custom)" if w.receipt_limit_override is not None else ""
        print(f"{w.id:36}  {w.name[:28]:28}  {plan_key(w):10}  {receipts:>14}  {users:>9}{custom}")


def cmd_set_plan(db, ref: str, plan: str) -> None:
    plan = plan.upper()
    if plan not in PLANS:
        sys.exit(f"Unknown plan {plan!r}. Choose one of: {', '.join(PLANS)}")
    w = _find(db, ref)
    old = plan_key(w)
    w.plan = plan
    db.commit()
    print(f"{w.name}: {old} -> {plan} (receipts {_fmt(receipt_limit(w))}/month, users {_fmt(user_limit(w))})")


def cmd_set_limit(db, ref: str, value: str) -> None:
    w = _find(db, ref)
    if value.lower() in ("none", "off", "clear"):
        w.receipt_limit_override = None
    else:
        try:
            n = int(value)
        except ValueError:
            sys.exit("The limit must be a whole number, or `none` to go back to the plan's limit.")
        if n < 0:
            sys.exit("The limit can't be negative.")
        w.receipt_limit_override = n
    db.commit()
    print(f"{w.name}: receipt limit is now {_fmt(receipt_limit(w))}/month")


def main(argv) -> None:
    if len(argv) < 2 or argv[1] in ("-h", "--help", "help"):
        print(__doc__)
        return
    db = SessionLocal()
    try:
        cmd = argv[1]
        if cmd == "list" and len(argv) == 2:
            cmd_list(db)
        elif cmd == "set-plan" and len(argv) == 4:
            cmd_set_plan(db, argv[2], argv[3])
        elif cmd == "set-limit" and len(argv) == 4:
            cmd_set_limit(db, argv[2], argv[3])
        else:
            print(__doc__)
            sys.exit(1)
    finally:
        db.close()


if __name__ == "__main__":
    main(sys.argv)
