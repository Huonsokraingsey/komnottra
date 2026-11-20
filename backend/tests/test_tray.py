"""
The Scan page's tray: photos are uploaded first (not read, not counted), pages of one
receipt are put together (at most 3), and Read turns a stack into one draft, counting
every page. The tray is private, has no timer, and is cleared when its owner leaves.
"""
import os
from unittest.mock import AsyncMock, patch

import pytest

from app.config import settings
from app.models.entities import Receipt, ReceiptPhoto
from app.services import tray as tray_service
from app.services.subscriptions import get_subscription, set_plan_now
from app.services.usage import scans_used
from tests.conftest import GEMINI_READ, PNG, auth_headers, make_png, read, upload


@pytest.fixture
def team(db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    set_plan_now(db, get_subscription(db, owner.id), "SMART")  # room for a team
    member = make_user("dara@co.test", "MEMBER", ws)
    return owner, member, ws


def _tray(client, user) -> list:
    res = client.get("/api/tray", headers=auth_headers(user))
    assert res.status_code == 200, res.text
    return res.json()["stacks"]


def _up(client, user, png: bytes = PNG) -> str:
    res = upload(client, user, png)
    assert res.status_code == 200, res.text
    return res.json()["stack"]["id"]


def _combine(client, user, *stack_ids):
    return client.post("/api/tray/combine", headers=auth_headers(user), json={"stackIds": list(stack_ids)})


def _file(ws_id: str, url: str) -> str:
    return os.path.join(settings.UPLOAD_DIR, ws_id, url.rsplit("/", 1)[1])


# ---------------------------------------------------------------------------
# Uploading
# ---------------------------------------------------------------------------

def test_uploading_puts_the_photo_in_your_tray_without_reading_or_counting(client, db, team):
    owner, member, ws = team
    stack = upload(client, member).json()["stack"]
    assert len(stack["photos"]) == 1 and stack["photos"][0]["url"].startswith("/uploads/")
    assert _tray(client, member) == [stack]
    assert scans_used(db, owner.id) == 0
    assert db.query(Receipt).count() == 0  # not a receipt (or a draft) yet
    assert client.get(stack["photos"][0]["url"], headers=auth_headers(member)).status_code == 200


def test_the_tray_is_private_to_its_uploader(client, team):
    owner, member, _ = team
    stack_id = _up(client, member)
    photo_id = _tray(client, member)[0]["photos"][0]["id"]
    assert _tray(client, owner) == []
    other = _up(client, owner)
    # The owner can't read, combine, split or remove Dara's photos.
    assert read(client, owner, stack_id).status_code == 404
    assert _combine(client, owner, other, stack_id).status_code == 404
    assert client.post(f"/api/tray/photos/{photo_id}/split", headers=auth_headers(owner)).status_code == 404
    assert client.delete(f"/api/tray/photos/{photo_id}", headers=auth_headers(owner)).status_code == 404
    assert len(_tray(client, member)) == 1


def test_only_images_are_accepted(client, team):
    _, member, _ = team
    res = client.post("/api/tray", headers=auth_headers(member),
                      files={"file": ("bill.pdf", b"%PDF-1.4 not an image", "application/pdf")})
    assert res.status_code == 400
    assert _tray(client, member) == []


def test_the_tray_has_a_size_cap(client, team, monkeypatch):
    _, member, _ = team
    monkeypatch.setattr(tray_service, "MAX_TRAY", 2)
    _up(client, member)
    _up(client, member)
    res = upload(client, member)
    assert res.status_code == 400 and "tray is full" in res.json()["detail"]


# ---------------------------------------------------------------------------
# Stacking pages
# ---------------------------------------------------------------------------

def test_combining_makes_one_stack_with_pages_in_order(client, team):
    _, member, _ = team
    a, b, c = _up(client, member), _up(client, member), _up(client, member)
    before = {s["id"]: s["photos"][0]["id"] for s in _tray(client, member)}
    res = _combine(client, member, b, a)  # drop a onto b: b keeps its place, a becomes page 2
    assert res.status_code == 200
    stacks = _tray(client, member)
    assert [s["id"] for s in stacks] == [b, c]
    assert [p["id"] for p in stacks[0]["photos"]] == [before[b], before[a]]


def test_a_receipt_has_at_most_three_pages(client, team):
    _, member, _ = team
    ids = [_up(client, member) for _ in range(4)]
    assert _combine(client, member, ids[0], ids[1], ids[2]).status_code == 200
    res = _combine(client, member, ids[0], ids[3])
    assert res.status_code == 400 and "at most 3 pages" in res.json()["detail"]
    assert [len(s["photos"]) for s in _tray(client, member)] == [3, 1]
    assert _combine(client, member, ids[3]).status_code == 400  # needs two


def test_reordering_pages(client, team):
    _, member, _ = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    pages = [p["id"] for p in _tray(client, member)[0]["photos"]]
    res = client.post(f"/api/tray/stacks/{a}/order", headers=auth_headers(member), json={"photoIds": pages[::-1]})
    assert res.status_code == 200
    assert [p["id"] for p in _tray(client, member)[0]["photos"]] == pages[::-1]
    # Every page, exactly once
    for bad in ([pages[0]], [pages[0], pages[0]], [pages[0], "someone-else"]):
        assert client.post(f"/api/tray/stacks/{a}/order", headers=auth_headers(member),
                           json={"photoIds": bad}).status_code == 400


def test_splitting_takes_a_page_out_without_deleting_it(client, db, team):
    _, member, ws = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    first, second = _tray(client, member)[0]["photos"]
    res = client.post(f"/api/tray/photos/{first['id']}/split", headers=auth_headers(member))
    assert res.status_code == 200
    stacks = _tray(client, member)
    assert sorted(len(s["photos"]) for s in stacks) == [1, 1]
    assert {s["photos"][0]["id"] for s in stacks} == {first["id"], second["id"]}
    assert os.path.exists(_file(ws.id, first["url"]))
    # The page left behind is page 1 of its stack now.
    left = db.get(ReceiptPhoto, second["id"])
    assert left.position == 1


def test_removing_a_photo_deletes_it_right_away(client, db, team):
    _, member, ws = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    first, second = _tray(client, member)[0]["photos"]
    assert client.delete(f"/api/tray/photos/{first['id']}", headers=auth_headers(member)).status_code == 200
    assert not os.path.exists(_file(ws.id, first["url"]))
    assert client.get(first["url"], headers=auth_headers(member)).status_code == 404
    assert [p["id"] for p in _tray(client, member)[0]["photos"]] == [second["id"]]
    assert db.get(ReceiptPhoto, second["id"]).position == 1
    assert client.delete(f"/api/tray/photos/{first['id']}", headers=auth_headers(member)).status_code == 404


# ---------------------------------------------------------------------------
# Reading
# ---------------------------------------------------------------------------

def test_reading_a_stack_sends_every_page_together_and_makes_one_draft(client, db, team):
    owner, member, _ = team
    page1, page2 = make_png("white"), make_png("black")
    a, b = _up(client, member, page1), _up(client, member, page2)
    _combine(client, member, a, b)
    fake = AsyncMock(return_value=GEMINI_READ)
    with patch("app.services.tray.extract_receipt_with_gemini", new=fake):
        res = client.post(f"/api/tray/stacks/{a}/read", headers=auth_headers(member))
    assert res.status_code == 200, res.text
    pages = fake.call_args.args[0]
    assert len(pages) == 2 and pages[0][1] == pages[1][1] == "image/png"
    assert pages[0][0] != pages[1][0]  # both photos, page 1 first

    draft = res.json()["draft"]
    assert draft["payee"] == "Brown Coffee" and len(draft["photos"]) == 2
    assert _tray(client, member) == []  # read photos leave the tray
    assert scans_used(db, owner.id) == 2  # every page counts
    rec = db.get(Receipt, draft["id"])
    assert (rec.status, rec.claimant_id) == ("DRAFT", member.id)
    assert [p.position for p in rec.photos] == [1, 2]
    # It shows up in the drafts list with both pages.
    drafts = client.get("/api/receipts/drafts", headers=auth_headers(member)).json()["drafts"]
    assert [p["id"] for p in drafts[0]["photos"]] == [p["id"] for p in draft["photos"]]


def test_submitted_receipts_list_their_pages(client, team):
    owner, member, _ = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    draft = read(client, member, a).json()["draft"]
    client.post("/api/receipts/drafts/submit", headers=auth_headers(member), json={"ids": [draft["id"]]})
    listed = client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]
    assert [p["id"] for p in listed[0]["photos"]] == [p["id"] for p in draft["photos"]]
    assert "imageUrl" not in listed[0]


def test_a_stack_is_read_only_if_every_page_fits_the_plan(client, db, make_user, make_workspace):
    owner = make_user("owner@co.test")
    make_workspace("Angkor", owner)
    sub = get_subscription(db, owner.id)
    set_plan_now(db, sub, "ENTERPRISE")
    sub.receipt_limit_override, sub.workspace_limit_override = 3, 1
    db.commit()
    single = _up(client, owner)
    assert read(client, owner, single).status_code == 200  # 1 used, 2 left
    a, b, c = _up(client, owner), _up(client, owner), _up(client, owner)
    _combine(client, owner, a, b, c)
    res = read(client, owner, a)
    assert res.status_code == 403 and res.headers["X-Komnottra-Error"] == "PLAN_LIMIT"
    assert "3 pages" in res.json()["detail"] and "only 2" in res.json()["detail"]
    assert scans_used(db, owner.id) == 1  # nothing counted
    assert len(_tray(client, owner)[0]["photos"]) == 3  # still in the tray
    # Taking a page out makes it fit.
    third = _tray(client, owner)[0]["photos"][2]["id"]
    client.post(f"/api/tray/photos/{third}/split", headers=auth_headers(owner))
    assert read(client, owner, a).status_code == 200
    assert scans_used(db, owner.id) == 3


def test_a_failed_read_counts_nothing_and_keeps_the_photos(client, db, team):
    owner, member, _ = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    res = read(client, member, a, error=RuntimeError("Gemini is down"))
    assert res.status_code == 502 and "still in the tray" in res.json()["detail"]
    assert scans_used(db, owner.id) == 0
    assert db.query(Receipt).count() == 0
    assert len(_tray(client, member)[0]["photos"]) == 2
    assert read(client, member, a).status_code == 200  # and can be read again


def test_photos_gemini_cant_make_sense_of_become_an_empty_draft_not_counted(client, db, team):
    owner, member, _ = team
    res = read(client, member, _up(client, member), result=None)
    assert res.status_code == 200
    draft = res.json()["draft"]
    assert draft["payee"] == "" and "couldn't read" in draft["warning"] and len(draft["photos"]) == 1
    assert scans_used(db, owner.id) == 0


def test_a_photo_removed_while_reading_stops_the_read(client, db, team):
    owner, member, _ = team
    a, b = _up(client, member), _up(client, member)
    _combine(client, member, a, b)
    second = _tray(client, member)[0]["photos"][1]["id"]

    async def remove_meanwhile(*args, **kwargs):
        # Another tab removes page 2 while Gemini is reading.
        client.delete(f"/api/tray/photos/{second}", headers=auth_headers(member))
        return GEMINI_READ

    with patch("app.services.tray.extract_receipt_with_gemini", new=remove_meanwhile):
        res = client.post(f"/api/tray/stacks/{a}/read", headers=auth_headers(member))
    assert res.status_code == 409
    assert db.query(Receipt).count() == 0 and scans_used(db, owner.id) == 0
    assert len(_tray(client, member)[0]["photos"]) == 1  # page 1 is still waiting


def test_a_locked_workspace_cant_add_or_read_photos_but_can_tidy_the_tray(client, db, team):
    owner, member, ws = team
    stack_id = _up(client, member)
    photo_id = _tray(client, member)[0]["photos"][0]["id"]
    ws.locked = True
    db.commit()
    res = upload(client, member)
    assert res.status_code == 403 and res.headers["X-Komnottra-Error"] == "WORKSPACE_LOCKED"
    assert read(client, member, stack_id).status_code == 403
    assert client.delete(f"/api/tray/photos/{photo_id}", headers=auth_headers(member)).status_code == 200


# ---------------------------------------------------------------------------
# Clean-up: no timer; cleared when its owner leaves
# ---------------------------------------------------------------------------

def _with_receipt_and_tray(client, user):
    """One submitted receipt, plus one photo still in the tray."""
    draft = read(client, user, _up(client, user)).json()["draft"]
    client.post("/api/receipts/drafts/submit", headers=auth_headers(user), json={"ids": [draft["id"]]})
    _up(client, user)
    waiting = _tray(client, user)[0]["photos"][0]
    return draft, waiting


def test_leaving_deletes_your_tray_but_your_receipts_stay(client, db, team):
    owner, member, ws = team
    draft, waiting = _with_receipt_and_tray(client, member)
    owners_photo = _up(client, owner)
    assert client.post("/api/workspace/leave", headers=auth_headers(member)).status_code == 200
    assert not os.path.exists(_file(ws.id, waiting["url"]))
    assert db.get(ReceiptPhoto, waiting["id"]) is None
    rec = db.get(Receipt, draft["id"])
    assert rec is not None and rec.claimant_id == member.id and len(rec.photos) == 1
    assert os.path.exists(_file(ws.id, draft["photos"][0]["url"]))
    assert [s["id"] for s in _tray(client, owner)] == [owners_photo]  # other people's trays untouched


def test_being_removed_deletes_your_tray_but_your_receipts_stay(client, db, team):
    owner, member, ws = team
    draft, waiting = _with_receipt_and_tray(client, member)
    res = client.request("DELETE", "/api/workspace/members", headers=auth_headers(owner), json={"memberId": member.id})
    assert res.status_code == 200
    assert db.get(ReceiptPhoto, waiting["id"]) is None
    assert not os.path.exists(_file(ws.id, waiting["url"]))
    assert db.get(Receipt, draft["id"]) is not None


def test_deleting_the_workspace_deletes_every_photo(client, db, team):
    owner, member, ws = team
    folder = os.path.join(settings.UPLOAD_DIR, ws.id)
    _with_receipt_and_tray(client, member)
    _up(client, owner)
    res = client.request("DELETE", "/api/workspace", headers=auth_headers(owner), json={"confirmName": "Angkor"})
    assert res.status_code == 200, res.text
    assert db.query(ReceiptPhoto).count() == 0 and db.query(Receipt).count() == 0
    assert not os.path.exists(folder)
