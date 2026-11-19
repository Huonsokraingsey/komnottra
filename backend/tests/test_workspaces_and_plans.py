"""
Plans belong to the account that owns the workspaces: one shared receipt allowance,
a cap on how many workspaces, downgrades at the next billing date, and locked workspaces.
People can belong to several workspaces, with a role in each.
(The billing rules themselves are tested in test_billing.py.)
"""
import io
from datetime import timedelta
from unittest.mock import AsyncMock, patch

import pytest
from PIL import Image

from app.config import settings
from app.core.billing_dates import add_months, period_from, today_kh
from app.core.rate_limit import limiter
from app.models.entities import Receipt, Workspace
from app.services.billing import next_period_paid
from app.services.payments import record_payment
from app.services.subscriptions import get_subscription, set_plan_now
from tests.conftest import auth_headers


def _png() -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "white").save(buf, format="PNG")
    return buf.getvalue()


PNG = _png()
GEMINI_OK = {"vendor": "Brown Coffee", "total": 4.5, "currency": "USD"}


@pytest.fixture
def gemini():
    with patch("app.routers.scan.extract_receipt_with_gemini", new=AsyncMock(return_value=GEMINI_OK)) as mock:
        yield mock


def _scan(client, user):
    return client.post("/api/scan", headers=auth_headers(user), files={"file": ("r.png", PNG, "image/png")})


def _switch(client, user, workspace_id):
    return client.post("/api/workspace/switch", headers=auth_headers(user), json={"workspaceId": workspace_id})


def _create(client, user, name):
    return client.post("/api/workspace/create", headers=auth_headers(user), json={"name": name})


def _me(client, user):
    """/api/auth/me reads the session cookie, as the browser (through the BFF) sends it."""
    token = auth_headers(user)["Authorization"].split(" ", 1)[1]
    client.cookies.set(settings.COOKIE_NAME, token)
    try:
        return client.get("/api/auth/me").json()["user"]
    finally:
        client.cookies.clear()


def _set_plan(db, user, plan):
    """Put the account on a plan straight away, with no payment (test setup)."""
    set_plan_now(db, get_subscription(db, user.id), plan)


def _reach_billing_date(db, user):
    """
    Pretend today is the account's billing date: the period ended yesterday. Whatever
    was paid for the next period stays paid; otherwise nothing is.
    """
    sub = get_subscription(db, user.id)
    t = today_kh()
    paid_next = next_period_paid(sub)
    sub.billing_day = t.day
    sub.period_start, sub.period_end = add_months(t, -1, t.day), t - timedelta(days=1)
    if paid_next:
        sub.paid_until = period_from(t, t.day)[1]
    elif sub.paid_until:
        sub.paid_until = sub.period_end
    db.commit()


# ---------------------------------------------------------------------------
# Workspace limits
# ---------------------------------------------------------------------------

def test_free_and_smart_get_one_workspace_growth_gets_three(client, db, make_user):
    owner = make_user("owner@co.test")
    assert _create(client, owner, "A").status_code == 200
    res = _create(client, owner, "B")
    assert res.status_code == 403 and res.headers["X-Komnottra-Error"] == "PLAN_LIMIT"

    _set_plan(db, owner, "SMART")
    assert _create(client, owner, "B").status_code == 403

    limiter.reset()  # workspace creation is rate limited to 5 an hour
    _set_plan(db, owner, "GROWTH")
    assert _create(client, owner, "B").status_code == 200
    assert _create(client, owner, "C").status_code == 200
    assert _create(client, owner, "D").status_code == 403


def test_creating_a_workspace_switches_to_it(client, db, make_user):
    owner = make_user("owner@co.test")
    _set_plan(db, owner, "GROWTH")
    _create(client, owner, "A")
    b = _create(client, owner, "B").json()["workspace"]["id"]
    me = _me(client, owner)
    assert me["workspaceId"] == b and me["role"] == "OWNER" and me["isPlanOwner"]
    assert [w["name"] for w in me["workspaces"]] == ["A", "B"]


# ---------------------------------------------------------------------------
# One receipt allowance shared by the owner's workspaces
# ---------------------------------------------------------------------------

def test_receipts_are_shared_across_the_owners_workspaces(client, db, make_user, gemini):
    owner = make_user("owner@co.test")
    _set_plan(db, owner, "ENTERPRISE")  # a deal of 3 receipts, so the limit is reached quickly
    sub = get_subscription(db, owner.id)
    sub.receipt_limit_override, sub.workspace_limit_override = 3, 5
    db.commit()
    a = _create(client, owner, "A").json()["workspace"]["id"]
    b = _create(client, owner, "B").json()["workspace"]["id"]

    _switch(client, owner, a)
    assert _scan(client, owner).status_code == 200
    assert _scan(client, owner).status_code == 200
    _switch(client, owner, b)
    assert _scan(client, owner).status_code == 200
    res = _scan(client, owner)  # 4th scan, in either workspace
    assert res.status_code == 403 and res.headers["X-Komnottra-Error"] == "PLAN_LIMIT"

    usage = client.get("/api/workspace/usage", headers=auth_headers(owner)).json()["usage"]
    assert usage["receiptsUsed"] == 3 and usage["receiptsLimit"] == 3
    assert usage["workspaceReceiptsUsed"] == 1
    assert {w["name"]: w["receiptsUsed"] for w in usage["workspaces"]} == {"A": 2, "B": 1}


def test_scans_count_against_the_workspace_owners_plan_not_the_scanners(client, db, make_user, make_workspace, gemini):
    sokha = make_user("sokha@b.test")
    ws_b = make_workspace("Company B", sokha)
    _set_plan(db, sokha, "SMART")
    dara = make_user("dara@a.test")
    make_workspace("Company A", dara)
    client.post("/api/workspace/invite", headers=auth_headers(sokha), json={"email": dara.email})
    invite_id = client.get("/api/workspace/invites/mine", headers=auth_headers(dara)).json()["invites"][0]["id"]
    assert client.post(f"/api/workspace/invites/{invite_id}/accept", headers=auth_headers(dara)).status_code == 200

    assert _scan(client, dara).status_code == 200  # accepting switched Dara to Company B

    from app.services.usage import scans_used
    assert scans_used(db, sokha.id) == 1
    assert scans_used(db, dara.id) == 0
    draft = db.query(Receipt).one()  # saved as Dara's draft, in the workspace that was scanned into
    assert (draft.status, draft.workspace_id, draft.claimant_id) == ("DRAFT", ws_b.id, dara.id)
    assert get_subscription(db, sokha.id) and ws_b.owner_id == sokha.id


def test_failed_scans_are_given_back(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    make_workspace("A", owner)
    with patch("app.routers.scan.extract_receipt_with_gemini", new=AsyncMock(side_effect=RuntimeError("down"))):
        assert _scan(client, owner).status_code == 502
    from app.services.usage import scans_used
    assert scans_used(db, owner.id) == 0


# ---------------------------------------------------------------------------
# Several workspaces per person: isolation and roles
# ---------------------------------------------------------------------------

def test_people_only_see_the_workspace_they_are_working_in(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    _set_plan(db, owner, "GROWTH")
    a = make_workspace("A", owner)
    b = make_workspace("B", owner)
    db.add_all([
        Receipt(workspace_id=a.id, claimant_id=owner.id, date="01/11/2026", payee="In A", image_url=""),
        Receipt(workspace_id=b.id, claimant_id=owner.id, date="01/11/2026", payee="In B", image_url=""),
    ])
    db.commit()

    _switch(client, owner, a.id)
    payees = [r["payee"] for r in client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]]
    assert payees == ["In A"]
    _switch(client, owner, b.id)
    payees = [r["payee"] for r in client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]]
    assert payees == ["In B"]


def test_cannot_switch_into_a_workspace_you_are_not_in(client, make_user, make_workspace):
    stranger = make_user("stranger@x.test")
    make_workspace("Mine", stranger)
    other = make_workspace("Theirs", make_user("other@y.test"))
    assert _switch(client, stranger, other.id).status_code == 404
    me = _me(client, stranger)
    assert me["workspaceName"] == "Mine"


def test_role_is_per_workspace(client, db, make_user, make_workspace):
    dara = make_user("dara@a.test")
    ws_a = make_workspace("A", dara)  # Dara owns A
    _set_plan(db, dara, "SMART")  # Free allows only Dara in A
    sokha = make_user("sokha@b.test")
    ws_b = make_workspace("B", sokha)
    from app.models.entities import WorkspaceMember
    db.add(WorkspaceMember(workspace_id=ws_b.id, user_id=dara.id, role="MEMBER"))  # Dara is a member in B
    rec = Receipt(workspace_id=ws_b.id, claimant_id=sokha.id, date="01/11/2026", payee="X", image_url="")
    db.add(rec)
    db.commit()

    _switch(client, dara, ws_b.id)
    res = client.patch("/api/receipts", headers=auth_headers(dara), json={"ids": [rec.id], "status": "APPROVED"})
    assert res.status_code == 403
    assert client.post("/api/workspace/invite", headers=auth_headers(dara), json={"email": "x@x.test"}).status_code == 403

    _switch(client, dara, ws_a.id)
    assert client.post("/api/workspace/invite", headers=auth_headers(dara), json={"email": "x@x.test"}).status_code == 200


def test_removed_members_lose_access_and_the_plan_owner_cannot_be_removed(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("A", owner)
    _set_plan(db, owner, "SMART")
    co_owner = make_user("co@co.test", role="OWNER", workspace=ws)
    member = make_user("m@co.test", role="MEMBER", workspace=ws)

    res = client.request("DELETE", "/api/workspace/members", headers=auth_headers(co_owner), json={"memberId": owner.id})
    assert res.status_code == 403
    res = client.request("DELETE", "/api/workspace/members", headers=auth_headers(co_owner), json={"memberId": member.id})
    assert res.status_code == 200
    assert client.get("/api/receipts", headers=auth_headers(member)).status_code == 400  # no workspace any more


def test_members_do_not_see_the_owners_other_workspaces(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    _set_plan(db, owner, "GROWTH")
    ws = make_workspace("A", owner)
    make_workspace("Secret Project", owner)
    member = make_user("m@co.test", workspace=ws)
    usage = client.get("/api/workspace/usage", headers=auth_headers(member)).json()["usage"]
    assert usage["workspaces"] is None and not usage["isPlanOwner"]
    assert usage["billing"] is None  # the bill is the owner's business


# ---------------------------------------------------------------------------
# Upgrades now, downgrades at the next billing date, locked workspaces
# ---------------------------------------------------------------------------

def _owner_with_three(client, db, make_user):
    owner = make_user("owner@co.test")
    record_payment(db, get_subscription(db, owner.id), "GROWTH")
    ids = [_create(client, owner, n).json()["workspace"]["id"] for n in ("A", "B", "C")]
    return owner, ids


def test_paying_for_a_cheaper_plan_switches_at_the_next_billing_date(client, db, make_user):
    owner, ids = _owner_with_three(client, db, make_user)
    record_payment(db, get_subscription(db, owner.id), "SMART")

    usage = client.get("/api/workspace/usage", headers=auth_headers(owner)).json()["usage"]
    assert usage["plan"] == "GROWTH"
    assert usage["billing"]["nextPlan"] == {"plan": "SMART", "planName": "Smart"}
    assert usage["billing"]["status"] == "active"  # the next period is paid
    assert not any(w.locked for w in db.query(Workspace).all())


def test_when_the_downgrade_arrives_the_newest_workspaces_lock(client, db, make_user, gemini):
    owner, (a, b, c) = _owner_with_three(client, db, make_user)
    record_payment(db, get_subscription(db, owner.id), "SMART")
    _reach_billing_date(db, owner)

    me = _me(client, owner)
    assert {w["name"]: w["locked"] for w in me["workspaces"]} == {"A": False, "B": True, "C": True}

    _switch(client, owner, c)
    res = _scan(client, owner)
    assert res.status_code == 403 and res.headers["X-Komnottra-Error"] == "WORKSPACE_LOCKED"
    assert client.post("/api/receipts/drafts/submit", headers=auth_headers(owner), json={"ids": ["x"]}).status_code == 403
    assert client.post("/api/workspace/invite", headers=auth_headers(owner), json={"email": "x@x.test"}).status_code == 403
    # Still viewable and exportable
    assert client.get("/api/receipts", headers=auth_headers(owner)).status_code == 200
    assert client.get("/api/export?template=ledger", headers=auth_headers(owner)).status_code == 200

    _switch(client, owner, a)
    assert _scan(client, owner).status_code == 200


def test_an_unpaid_plan_goes_to_free_on_the_billing_date_and_paying_again_unlocks(client, db, make_user):
    owner, (a, b, c) = _owner_with_three(client, db, make_user)
    _reach_billing_date(db, owner)  # Growth's next period was never paid

    usage = client.get("/api/workspace/usage", headers=auth_headers(owner)).json()["usage"]
    assert usage["plan"] == "FREE" and usage["receiptsLimit"] == 30
    assert usage["billing"]["ended"]["plan"] == "GROWTH"
    assert {w["name"]: w["locked"] for w in usage["workspaces"]} == {"A": False, "B": True, "C": True}

    record_payment(db, get_subscription(db, owner.id), "GROWTH")
    db.expire_all()
    assert not any(w.locked for w in db.query(Workspace).all())
    usage = client.get("/api/workspace/usage", headers=auth_headers(owner)).json()["usage"]
    assert usage["plan"] == "GROWTH" and usage["billing"]["ended"] is None
    assert usage["resetsOn"] == usage["billing"]["renewsOn"]


def test_upgrading_unlocks_straight_away(client, db, make_user):
    owner, _ = _owner_with_three(client, db, make_user)
    _set_plan(db, owner, "SMART")
    assert sum(w.locked for w in db.query(Workspace).all()) == 2
    _set_plan(db, owner, "GROWTH")
    db.expire_all()
    assert not any(w.locked for w in db.query(Workspace).all())


def test_owner_chooses_which_workspace_stays_active_once_per_billing_period(client, db, make_user):
    owner, (a, b, c) = _owner_with_three(client, db, make_user)
    _set_plan(db, owner, "SMART")
    h = auth_headers(owner)

    assert client.post("/api/workspace/active", headers=h, json={"workspaceIds": [a, c]}).status_code == 400  # must be 1
    assert client.post("/api/workspace/active", headers=h, json={"workspaceIds": [c]}).status_code == 200
    db.expire_all()
    assert {w.name: w.locked for w in db.query(Workspace).all()} == {"A": True, "B": True, "C": False}

    res = client.post("/api/workspace/active", headers=h, json={"workspaceIds": [b]})
    assert res.status_code == 429


def test_cannot_get_around_the_limit_by_creating_more_while_locked(client, db, make_user):
    owner, _ = _owner_with_three(client, db, make_user)
    _set_plan(db, owner, "SMART")
    assert _create(client, owner, "D").status_code == 403


def test_deleting_a_workspace_frees_a_slot(client, db, make_user):
    owner, (a, b, c) = _owner_with_three(client, db, make_user)
    _set_plan(db, owner, "SMART")  # A active, B and C locked
    _set_plan(db, owner, "ENTERPRISE")
    sub = get_subscription(db, owner.id)
    sub.receipt_limit_override, sub.workspace_limit_override = 1000, 2  # a deal: A and B active, C locked
    from app.services.subscriptions import sync_workspace_locks
    sync_workspace_locks(db, sub)
    db.commit()

    _switch(client, owner, a)
    h = auth_headers(owner)
    assert client.request("DELETE", "/api/workspace", headers=h, json={"confirmName": "wrong"}).status_code == 400
    assert client.request("DELETE", "/api/workspace", headers=h, json={"confirmName": "A"}).status_code == 200
    db.expire_all()
    assert {w.name: w.locked for w in db.query(Workspace).all()} == {"B": False, "C": False}


def test_only_the_plan_owner_can_delete_a_workspace(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("A", owner)
    _set_plan(db, owner, "SMART")
    co_owner = make_user("co@co.test", role="OWNER", workspace=ws)
    res = client.request("DELETE", "/api/workspace", headers=auth_headers(co_owner), json={"confirmName": "A"})
    assert res.status_code == 403


# ---------------------------------------------------------------------------
# Leaving a workspace
# ---------------------------------------------------------------------------

def test_members_can_leave_and_move_to_their_next_workspace(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Their Co", owner)
    _set_plan(db, owner, "SMART")
    dara = make_user("dara@a.test")
    make_workspace("Dara Co", dara)
    from app.models.entities import WorkspaceMember
    db.add(WorkspaceMember(workspace_id=ws.id, user_id=dara.id, role="OWNER"))  # a co-owner can leave too
    db.commit()
    _switch(client, dara, ws.id)

    res = client.post("/api/workspace/leave", headers=auth_headers(dara))
    assert res.status_code == 200
    me = _me(client, dara)
    assert me["workspaceName"] == "Dara Co"
    assert [w["name"] for w in me["workspaces"]] == ["Dara Co"]
    assert _switch(client, dara, ws.id).status_code == 404  # no way back in without a new invite


def test_leaving_your_only_workspace_sends_you_to_setup(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Their Co", owner)
    _set_plan(db, owner, "SMART")
    member = make_user("m@co.test", workspace=ws)
    assert client.post("/api/workspace/leave", headers=auth_headers(member)).status_code == 200
    assert _me(client, member)["workspaceId"] is None


def test_the_plan_owner_cannot_leave(client, make_user, make_workspace):
    owner = make_user("owner@co.test")
    make_workspace("Mine", owner)
    res = client.post("/api/workspace/leave", headers=auth_headers(owner))
    assert res.status_code == 400 and "Delete it from Settings" in res.json()["detail"]
