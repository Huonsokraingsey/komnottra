"""
Read receipts are saved as drafts straight away: private to the person who read them, kept
out of lists, approvals and exports, and sent to Approvals only when submitted.
"""
import io

import pytest

from app.models.entities import Receipt
from tests.conftest import auth_headers, scan

READ = {
    "vendor": "Brown Coffee", "receiptNo": "A-17", "date": "18/11/2026", "total": 4.5, "currency": "USD",
    "vat": 0.41, "vendorTin": "K001-123", "category": "Meals", "department": "Sales",
    "items": [{"name": "Latte", "qty": 2, "unitPrice": 2.25, "total": 4.5}], "totalQty": 2,
}


@pytest.fixture
def team(make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    member = make_user("member@co.test", "MEMBER", ws)
    return owner, member, ws


def _scan(client, user, result=READ):
    """Upload one photo and read it: returns the draft."""
    res = scan(client, user, result)
    assert res.status_code == 200, res.text
    return res.json()["draft"]


def _drafts(client, user):
    return client.get("/api/receipts/drafts", headers=auth_headers(user)).json()["drafts"]


def _receipts(client, user):
    return client.get("/api/receipts", headers=auth_headers(user)).json()["receipts"]


def test_a_scan_is_saved_as_the_scanners_draft(client, team):
    owner, member, _ = team
    draft = _scan(client, member)
    assert (draft["payee"], draft["receiptNo"], draft["date"], draft["total"], draft["currency"]) == \
        ("Brown Coffee", "A-17", "2026-11-18", 4.5, "USD")
    assert (draft["category"], draft["department"], draft["vendorTin"], draft["qty"]) == ("Meals", "Sales", "K001-123", 2)
    assert draft["items"] == [{"name": "Latte", "qty": 2, "unitPrice": 2.25, "total": 4.5}]
    assert draft["isReviewed"] is False
    assert len(draft["photos"]) == 1 and draft["photos"][0]["url"].startswith("/uploads/")

    # Still there when the page is opened again (any device), and only for its scanner.
    assert [d["id"] for d in _drafts(client, member)] == [draft["id"]]
    assert _drafts(client, owner) == []
    assert _receipts(client, owner) == [] and _receipts(client, member) == []
    stats = client.get("/api/receipts", headers=auth_headers(owner)).json()["stats"]
    assert stats["totalCount"] == 0 and stats["pendingCount"] == 0


def test_a_scan_that_read_nothing_says_so(client, team):
    _, member, _ = team
    draft = _scan(client, member, {"vendor": "", "total": 0})
    assert draft["payee"] == "" and draft["total"] == 0
    assert "couldn't read" in draft["warning"]


def test_edits_are_saved_and_amounts_recalculated(client, db, team):
    _, member, _ = team
    draft = _scan(client, member)
    res = client.patch(f"/api/receipts/drafts/{draft['id']}", headers=auth_headers(member), json={
        "payee": "Brown Coffee BKK", "total": 20500, "currency": "KHR", "vat": 0, "isReviewed": True,
        "description": "Team coffee", "items": [{"name": "Latte", "qty": 1, "total": 20500}],
        "photos": [{"id": draft["photos"][0]["id"], "rotation": 450, "url": "/uploads/other.jpg"},
                   {"id": "not-its-photo", "rotation": 90}],
    })
    assert res.status_code == 200, res.text
    saved = res.json()["draft"]
    assert (saved["payee"], saved["total"], saved["currency"], saved["isReviewed"]) == ("Brown Coffee BKK", 20500, "KHR", True)
    assert (saved["description"], len(saved["items"])) == ("Team coffee", 1)
    assert saved["photos"] == [{**draft["photos"][0], "rotation": 90}]  # turned; the photo itself can't change
    assert _drafts(client, member)[0]["payee"] == "Brown Coffee BKK"


def test_nobody_else_can_touch_a_draft(client, team):
    owner, member, _ = team
    draft = _scan(client, member)
    assert client.patch(f"/api/receipts/drafts/{draft['id']}", headers=auth_headers(owner),
                        json={"payee": "x"}).status_code == 404
    assert client.post("/api/receipts/drafts/submit", headers=auth_headers(owner),
                       json={"ids": [draft["id"]]}).status_code == 400
    assert client.post("/api/receipts/drafts/discard", headers=auth_headers(owner),
                       json={"ids": [draft["id"]]}).json()["count"] == 0
    # The normal receipt routes don't reach drafts either.
    assert client.patch("/api/receipts", headers=auth_headers(owner),
                        json={"id": draft["id"], "status": "APPROVED"}).status_code == 404
    assert client.delete(f"/api/receipts?id={draft['id']}", headers=auth_headers(owner)).status_code == 404
    assert len(_drafts(client, member)) == 1


def test_submitting_sends_drafts_to_approvals(client, db, team):
    owner, member, _ = team
    first = _scan(client, member)
    blank = _scan(client, member, {"vendor": "", "total": 0})
    res = client.post("/api/receipts/drafts/submit", headers=auth_headers(member),
                      json={"ids": [first["id"], blank["id"]]})
    assert res.json()["count"] == 2
    assert _drafts(client, member) == []
    pending = {r["id"]: r for r in _receipts(client, owner)}
    assert {r["status"] for r in pending.values()} == {"PENDING"}
    assert pending[first["id"]]["items"][0]["name"] == "Latte"
    # Blank stays blank: no "Unknown Vendor" or "—" stand-ins saved as if they were real values.
    blank_rec = pending[blank["id"]]
    assert (blank_rec["payee"], blank_rec["receiptNo"], blank_rec["vendorTin"]) == ("", "", "")


def test_gemini_stand_ins_for_missing_values_become_empty():
    from app.services.gemini_ocr import normalize_ocr_result
    for stand_in in ("—", "-", "N/A", "none", "null", "Unknown", "  "):
        out = normalize_ocr_result({"vendor": stand_in, "receiptNo": stand_in, "vendorTin": stand_in, "total": 5})
        assert (out["vendor"], out["receiptNo"], out["vendorTin"]) == ("", "", ""), stand_in
    out = normalize_ocr_result({"vendor": "Brown Coffee", "receiptNo": "A-17", "vendorTin": "K001-123456789", "total": 5})
    assert (out["vendor"], out["receiptNo"], out["vendorTin"]) == ("Brown Coffee", "A-17", "K001-123456789")


def test_exports_leave_missing_values_empty_and_show_zero_as_0_00(client, db, team):
    from openpyxl import load_workbook
    owner, member, _ = team
    draft = _scan(client, member, {"vendor": "", "total": 10, "currency": "USD", "date": "18/11/2026"})
    client.post("/api/receipts/drafts/submit", headers=auth_headers(member), json={"ids": [draft["id"]]})
    client.patch("/api/receipts", headers=auth_headers(owner), json={"id": draft["id"], "status": "APPROVED"})

    ledger = load_workbook(io.BytesIO(client.get("/api/export?template=ledger", headers=auth_headers(owner)).content)).active
    cells = [c.value for row in ledger.iter_rows() for c in row]
    assert "—" not in cells and "-" not in cells and "Unknown Vendor" not in cells

    res = client.get("/api/export?template=purchase_record&month=2026-11", headers=auth_headers(owner))
    assert res.status_code == 200, res.text
    gdt = load_workbook(io.BytesIO(res.content)).active
    values = [c.value for row in gdt.iter_rows() for c in row]
    assert "—" not in values and "-" not in values  # zero amounts are 0 shown as 0.00, not "-"
    zeros = [c for row in gdt.iter_rows() for c in row if c.value == 0 and c.number_format == "#,##0.00"]
    assert zeros, "a zero amount (e.g. no VAT) should be 0 formatted as 0.00"


def test_a_receipt_can_only_be_approved_or_rejected(client, team):
    owner, member, _ = team
    rid = _scan(client, member)["id"]
    client.post("/api/receipts/drafts/submit", headers=auth_headers(member), json={"ids": [rid]})
    for body in ({"id": rid, "status": "REIMBURSED"}, {"ids": [rid], "status": "REIMBURSED"}):
        assert client.patch("/api/receipts", headers=auth_headers(owner), json=body).status_code == 400
    assert client.patch("/api/receipts", headers=auth_headers(owner), json={"id": rid, "status": "APPROVED"}).status_code == 200
    assert _receipts(client, owner)[0]["status"] == "APPROVED"


def test_discarding_deletes_only_your_drafts(client, db, team):
    owner, member, _ = team
    mine = _scan(client, member)
    theirs = _scan(client, owner)
    res = client.post("/api/receipts/drafts/discard", headers=auth_headers(member), json={"ids": [mine["id"], theirs["id"]]})
    assert res.json()["count"] == 1
    assert _drafts(client, member) == [] and len(_drafts(client, owner)) == 1


def test_exports_never_include_drafts(client, db, team):
    owner, member, ws = team
    _scan(client, member)
    assert db.query(Receipt).filter(Receipt.status == "DRAFT").count() == 1
    res = client.get("/api/export?template=ledger&status=DRAFT", headers=auth_headers(owner))
    assert res.status_code in (200, 404)
    if res.status_code == 200:
        from openpyxl import load_workbook
        sheet = load_workbook(io.BytesIO(res.content)).active
        assert all("Brown Coffee" not in str(c.value) for row in sheet.iter_rows() for c in row)


def _submitted(client, team):
    owner, member, _ = team
    rid = _scan(client, member)["id"]
    client.post("/api/receipts/drafts/submit", headers=auth_headers(member), json={"ids": [rid]})
    return rid


def _set(client, user, body):
    return client.patch("/api/receipts", headers=auth_headers(user), json=body)


def test_an_owner_can_change_a_decision_or_send_it_back_to_waiting(client, db, team):
    owner, member, _ = team
    rid = _submitted(client, team)
    assert _set(client, owner, {"id": rid, "status": "APPROVED"}).status_code == 200
    assert db.get(Receipt, rid).approved_by_id == owner.id

    # Approved -> rejected, with a reason; no longer "approved by" anyone.
    assert _set(client, owner, {"id": rid, "status": "REJECTED", "rejectionReason": "Duplicate"}).status_code == 200
    db.expire_all()
    rec = db.get(Receipt, rid)
    assert (rec.status, rec.approved_by_id, rec.rejection_reason) == ("REJECTED", None, "Duplicate")

    # Rejected -> back to waiting: the old reason goes.
    assert _set(client, owner, {"id": rid, "status": "PENDING"}).status_code == 200
    db.expire_all()
    rec = db.get(Receipt, rid)
    assert (rec.status, rec.approved_by_id, rec.rejection_reason) == ("PENDING", None, None)


def test_changing_decisions_in_bulk_clears_what_no_longer_applies(client, db, team):
    owner, member, _ = team
    a, b = _submitted(client, team), _submitted(client, team)
    _set(client, owner, {"ids": [a, b], "status": "REJECTED", "rejectionReason": "Blurry"})
    assert _set(client, owner, {"ids": [a, b], "status": "APPROVED"}).status_code == 200
    db.expire_all()
    for rid in (a, b):
        rec = db.get(Receipt, rid)
        assert (rec.status, rec.approved_by_id, rec.rejection_reason) == ("APPROVED", owner.id, None)
    assert _set(client, owner, {"ids": [a], "status": "PENDING"}).status_code == 200
    db.expire_all()
    assert (db.get(Receipt, a).status, db.get(Receipt, a).approved_by_id) == ("PENDING", None)


def test_members_cannot_change_a_decision(client, team):
    owner, member, _ = team
    rid = _submitted(client, team)
    _set(client, owner, {"id": rid, "status": "APPROVED"})
    assert _set(client, member, {"id": rid, "status": "PENDING"}).status_code == 403
    assert _set(client, member, {"ids": [rid], "status": "REJECTED"}).status_code == 403
    assert _receipts(client, owner)[0]["status"] == "APPROVED"


def test_saving_an_approved_receipt_unchanged_keeps_who_approved_it(client, db, team):
    owner, member, _ = team
    rid = _submitted(client, team)
    _set(client, owner, {"id": rid, "status": "APPROVED"})
    assert _set(client, owner, {"id": rid, "status": "APPROVED", "payee": "Brown Coffee"}).status_code == 200
    db.expire_all()
    assert db.get(Receipt, rid).approved_by_id == owner.id
