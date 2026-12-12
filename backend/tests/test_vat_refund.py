"""
VAT refund preparation: the per-line CamDX checks, the VAT 200 boxes, filing (carry forward
or a simulated refund claim), reminders and the refund pack. CamDX is faked with records
shaped like the sandbox's; nothing reaches the internet.

The company under test is Samdech Sothearos (TIN-0001, ORGANIZATION-0014): it sells at
0% and at 10%, and buys from a guesthouse, a shop with an expired patent and a closed
business. Purchase cases cover every check: declared and not, VOID, a payment receipt in
place of the invoice, 0% VAT, not in GDT's records, a duplicate, an inactive TIN, no TIN,
the wrong month and a simple receipt.
"""
import io
import json
from datetime import date, datetime, timedelta

import httpx
import pytest
from openpyxl import load_workbook

from app.config import settings
from app.models.entities import ExchangeLog, Receipt, VatReturn
from app.services import camdx_client, gemini_ocr, vat_refund
from app.services.camdx_client import CamdxClient
from tests.conftest import auth_headers

TODAY = date(2026, 12, 13)
US, GUESTHOUSE, SHOP, CLOSED = "ORGANIZATION-0014", "ORGANIZATION-0015", "ORGANIZATION-0018", "ORGANIZATION-0030"


def org(i, name):
    return {"id": i, "legal_name": name, "kind": "BUSINESS", "status": "ACTIVE", "area_id": "GEO-AREA-0003"}


def doc(i, ref, supplier, buyer, net, vat, kind="INVOICE", status="VERIFIED", day="2026-11-20", related=None):
    return {"id": i, "document_type": kind, "document_ref": ref, "supplier_id": supplier, "buyer_id": buyer,
            "issued_on": day, "currency": "KHR", "status": status, "verification_authority_id": supplier,
            "lines": [], "net_amount": str(net), "tax_amount": str(vat), "total_amount": str(net + vat),
            "related_document_ids": related or []}


def sale_return(i, org_id, ids, period="2026-11"):
    return {"id": i, "organization_id": org_id, "document_ids": ids, "period": period, "direction": "SALE",
            "status": "SUBMITTED"}


DATA = {
    "/moc/open-api/v1/organizations": [
        {**org(US, "Samdech Sothearos handicraft workshop"), "company_telephone_number": "+855 12 399 414",
         "company_email": "office@samdech.test", "company_address": {"house": "140", "street": "Preah Norodom Blvd"},
         "main_business_activity": {"code": "3290", "description_en": "Other manufacturing"}},
        org(GUESTHOUSE, "Tuol Tumpung guesthouse"),
        org(SHOP, "Phum Pir mini mart"), org(CLOSED, "Old Market trading"),
    ],
    "/mef/open-api/v1/tax-registrations": [
        {"id": "TR-1", "organization_id": US, "tin": "TIN-0001", "status": "ACTIVE"},
        {"id": "TR-2", "organization_id": GUESTHOUSE, "tin": "TIN-0002", "status": "ACTIVE"},
        {"id": "TR-3", "organization_id": SHOP, "tin": "TIN-0003", "status": "ACTIVE"},
        {"id": "TR-9", "organization_id": CLOSED, "tin": "TIN-0009", "status": "INACTIVE"},
    ],
    "/mef/open-api/v1/commercial-documents": [
        doc("CD-1", "DOC-0201", GUESTHOUSE, US, 20000, 2000),                     # all good
        doc("CD-2", "DOC-0202", GUESTHOUSE, US, 10000, 1000),                     # not declared
        doc("CD-3", "DOC-0203", SHOP, US, 5000, 500),                             # supplier patent expired
        doc("CD-4", "DOC-0204", GUESTHOUSE, US, 3000, 300, status="VOID"),
        doc("CD-5", "DOC-0205", GUESTHOUSE, US, 3000, 300, kind="RECEIPT", status="DRAFT", related=["CD-6"]),
        doc("CD-6", "DOC-0206", GUESTHOUSE, US, 2000, 200),                       # the invoice behind CD-5
        doc("CD-7", "DOC-0207", GUESTHOUSE, US, 8000, 0),                         # 0% VAT
        doc("CD-8", "DOC-0208", GUESTHOUSE, US, 4000, 400, day="2026-10-28"),     # October's invoice
        doc("CD-9", "DOC-0209", GUESTHOUSE, US, 6000, 600),                       # good, not approved yet
        # Our sales: one at 0%, one at 10%.
        {**doc("CD-20", "DOC-0300", US, SHOP, 30000, 0),
         "lines": [{"description": "Lacquer box", "quantity": 10, "unit_price": "3000", "net_amount": "30000"}]},
        doc("CD-21", "DOC-0301", US, GUESTHOUSE, 10000, 1000),
    ],
    "/mef/open-api/v1/tax-submissions": [
        sale_return("TS-1", GUESTHOUSE, ["CD-1", "CD-6", "CD-7", "CD-9"]),
        sale_return("TS-2", GUESTHOUSE, ["CD-8"], period="2026-10"),
        sale_return("TS-3", SHOP, ["CD-3"]),
        sale_return("TS-4", US, ["CD-20", "CD-21"]),
    ],
    "/mef/open-api/v1/patents": [
        {"id": "P-1", "company_single_id": GUESTHOUSE, "tin": "TIN-0002", "patent_year": 2026,
         "valid_until": "2026-12-31", "status": "ACTIVE"},
        {"id": "P-0", "company_single_id": GUESTHOUSE, "tin": "TIN-0002", "patent_year": 2025,
         "valid_until": "2025-12-31", "status": "EXPIRED"},
        {"id": "P-3", "company_single_id": SHOP, "tin": "TIN-0003", "patent_year": 2025,
         "valid_until": "2025-12-31", "status": "EXPIRED"},
        {"id": "P-4", "company_single_id": US, "tin": "TIN-0001", "patent_year": 2026,
         "valid_until": "2026-12-31", "status": "ACTIVE"},
    ],
    "/mop/open-api/v1/geo-areas": [
        {"id": "GEO-AREA-0003", "code": "AREA-0003", "level": "COMMUNE", "name_en": "Tonle Basak",
         "parent_code": "AREA-0002"},
        {"id": "GEO-AREA-0002", "code": "AREA-0002", "level": "DISTRICT", "name_en": "Chamkar Mon",
         "parent_code": "AREA-0001"},
        {"id": "GEO-AREA-0001", "code": "AREA-0001", "level": "PROVINCE", "name_en": "Phnom Penh"},
    ],
}


class FakeCamdx:
    def __init__(self):
        self.down = False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if self.down:
            raise httpx.ConnectTimeout("down", request=request)
        if request.headers.get("authorization") != "Bearer test-token":
            return httpx.Response(401, json={"code": 401})
        params = dict(request.url.params)
        limit, offset = int(params.pop("limit")), int(params.pop("offset"))
        rows = [r for r in DATA[request.url.path] if all(str(r.get(k)) == v for k, v in params.items())]
        return httpx.Response(200, json={"items": rows[offset:offset + limit], "total": len(rows),
                                         "limit": limit, "offset": offset},
                              headers={"x-correlation-id": "corr-1"})


@pytest.fixture
def camdx(monkeypatch):
    fake = FakeCamdx()
    monkeypatch.setattr(settings, "CAMDX_ENABLED", True)
    monkeypatch.setattr(settings, "CAMDX_API_TOKEN", "test-token")
    monkeypatch.setattr(camdx_client, "_client",
                        CamdxClient("https://camdx.test", "test-token", 5, 0, transport=httpx.MockTransport(fake)))
    monkeypatch.setattr(vat_refund, "today_kh", lambda: TODAY)
    return fake


@pytest.fixture
def team(db, make_user, make_workspace):
    owner = make_user("owner@samdech.test")
    ws = make_workspace("Samdech", owner)
    ws.company_tin = "TIN-0001"
    db.commit()
    member = make_user("member@samdech.test", "MEMBER", ws)
    return owner, member, ws


_seq = [0]


def receipt(db, ws, owner, ref, tin, total, vat, status="APPROVED", payee="Tuol Tumpung guesthouse",
            day="2026-11-20", kind="EXPENSE", doc_type=None):
    _seq[0] += 1
    raw = {"items": [{"name": "Room night", "qty": 1, "unitPrice": total, "total": total}], "qty": 1}
    if doc_type:
        raw["documentType"] = doc_type
    rec = Receipt(workspace_id=ws.id, claimant_id=owner.id, status=status, date=day, payee=payee,
                  receipt_no=ref, vendor_tin=tin, type=kind, currency="KHR", rate=1.0, total=total, vat=vat,
                  amount_excl_vat=total - vat, total_base_equiv=total, raw_extracted_json=json.dumps(raw),
                  created_at=datetime(2026, 12, 1) + timedelta(minutes=_seq[0]))
    db.add(rec)
    db.commit()
    return rec


@pytest.fixture
def books(db, team):
    owner, _, ws = team
    r = lambda *a, **k: receipt(db, ws, owner, *a, **k)
    return {
        "good": r("DOC-0201", "TIN-0002", 22000, 2000),
        "undeclared": r("DOC-0202", "TIN-0002", 11000, 1000),
        "patent": r("DOC-0203", "TIN-0003", 5500, 500, payee="Phum Pir mini mart"),
        "void": r("DOC-0204", "TIN-0002", 3300, 300),
        "payslip": r("DOC-0205", "TIN-0002", 3300, 300, status="PENDING"),
        "zero": r("DOC-0207", "TIN-0002", 8000, 0),
        "paper": r("INV-PAPER-1", "TIN-0002", 1100, 100),
        "dup": r("DOC 0201", "TIN-0002", 22000, 2000),
        "closed": r("OM-1", "TIN-0009", 2200, 200, payee="Old Market trading"),
        "pending": r("DOC-0209", "TIN-0002", 6600, 600, status="PENDING"),
        "notin": r("", "", 5000, 0, payee="Street stall"),
        "october": r("DOC-0208", "TIN-0002", 4400, 400, day="2026-11-02"),
        "slip": r("TILL-77", "TIN-0002", 1100, 100, doc_type="receipt"),
        # Not purchase lines this month:
        "rejected": r("DOC-0206", "TIN-0002", 2200, 200, status="REJECTED"),
        "income": r("DOC-0301", "TIN-0002", 11000, 1000, kind="INCOME"),
        "earlier": r("X-1", "TIN-0002", 1100, 100, day="2026-10-05"),
    }


def get_vat(client, user, period="2026-11"):
    return client.get(f"/api/camdx/vat?period={period}", headers=auth_headers(user))


def by_ref(payload):
    return {l["ref"]: l for l in payload["lines"]}


def check(line, code):
    return next(c for c in line["checks"] if c["code"] == code)


# ---------------------------------------------------------------------------
# The checks
# ---------------------------------------------------------------------------

def test_each_purchase_gets_its_checks(client, camdx, team, books):
    owner, _, _ = team
    res = get_vat(client, owner)
    assert res.status_code == 200, res.text
    lines = by_ref(res.json())
    assert len(lines) == 13  # rejected, income and October's receipt aren't lines

    good = lines["DOC-0201"]
    assert good["status"] == "ok" and good["counts"] and good["gdtRef"] == "DOC-0201"
    assert {c["code"]: c["level"] for c in good["checks"]} == {
        "tin": "ok", "name": "ok", "invoice": "ok", "amounts": "ok", "declared": "ok", "patent": "ok", "document": "ok"}

    assert lines["DOC-0202"]["status"] == "fix"
    assert "hasn't declared" in check(lines["DOC-0202"], "declared")["message"]
    assert check(lines["DOC-0203"], "patent")["level"] == "warn"
    assert lines["DOC-0204"]["status"] == "no" and "void" in check(lines["DOC-0204"], "invoice")["message"]

    payslip = lines["DOC-0205"]
    assert payslip["status"] == "fix" and payslip["gdtRef"] == "DOC-0206"
    assert "not a tax invoice" in check(payslip, "invoice")["message"]
    assert check(payslip, "amounts")["level"] == "warn"   # paid 3,300 against a 2,200 invoice

    assert lines["DOC-0207"]["status"] == "no" and "nothing to claim" in check(lines["DOC-0207"], "document")["message"]
    assert lines["INV-PAPER-1"]["status"] == "fix"
    assert "CamInvoice" in check(lines["INV-PAPER-1"], "invoice")["message"]
    assert lines["DOC 0201"]["status"] == "no" and check(lines["DOC 0201"], "duplicate")["level"] == "fail"
    assert lines["OM-1"]["status"] == "no" and "inactive" in check(lines["OM-1"], "tin")["message"]
    assert lines["DOC-0209"]["status"] == "ok" and not lines["DOC-0209"]["counts"]   # waiting for approval
    assert lines[""]["status"] == "no" and check(lines[""], "tin")["level"] == "fail"
    assert check(lines["DOC-0208"], "month")["level"] == "warn"
    assert lines["TILL-77"]["status"] == "no" and "simple receipt" in check(lines["TILL-77"], "document")["message"]


def test_vat_boxes_and_summary(client, camdx, team, books):
    owner, _, _ = team
    body = get_vat(client, owner).json()
    b = body["boxes"]
    assert b["07"] == 20000 and b["08"] == 2000            # only the approved, clean line
    assert b["12"] == 30000 and b["13"] == 0               # no-VAT sale to a local buyer: not an export
    assert b["14"] == 10000 and b["15"] == 1000            # 10% sales from our own SALE return
    assert b["11"] == 2000 and b["16"] == 0
    assert b["17"] == 0 and b["18"] == 1000                # not filed: shown as carried forward
    # Not creditable: void 3,000 + 0% 8,000 + duplicate 20,000 + inactive 2,000 + no TIN 5,000 + slip 1,000
    assert b["06"] == 39000
    s = body["summary"]
    assert s["credit"] == 1000 and s["claimable"] == 2000 and s["waitingApproval"] == 600
    assert s["lines"] == {"ok": 2, "fix": 5, "no": 6}
    assert body["sales"]["invoices"] == 2
    assert body["dueDate"] == "2026-12-25" and body["paperDueDate"] == "2026-12-20"   # E-Filing; paper
    assert "2026-11" in body["periods"] and body["filed"] is None
    assert body["enterprise"] == {"name": "Samdech Sothearos handicraft workshop", "activity": "Other manufacturing",
                                  "address": "No. 140, Preah Norodom Blvd, Tonle Basak",
                                  "house": "140", "street": "Preah Norodom Blvd", "sangkat": "Tonle Basak",
                                  "district": "Chamkar Mon", "municipality": "Phnom Penh",
                                  "phone": "+855 12 399 414", "email": "office@samdech.test"}
    assert any("due by 25 Dec 2026 on E-Filing" in r["message"] and "20 Dec 2026 if you file on paper" in r["message"]
               for r in body["reminders"])
    # One month of credit, not an exporter: no refund yet, the credit carries forward
    refund = body["refund"]
    assert refund["eligible"] is False and refund["creditMonths"] == 1 and refund["eligibleFrom"] == "2027-02"
    assert "more than three months in a row" in refund["reason"]
    # The pre-review for GDT's officer: the one claimed line is matched on all five GDT checks
    pr = body["preReview"]
    assert pr["claimed"] == 1 and pr["matched"] == 1 and pr["manual"] == 0 and pr["claimedVat"] == 2000
    assert set(pr["items"][0]["evidence"]) == {"tin", "invoice", "amounts", "declared", "patent"}
    assert pr["heldBack"]["count"] == 12 and pr["sources"]


def test_checks_are_logged(client, db, camdx, team, books):
    owner, _, ws = team
    get_vat(client, owner)
    logs = db.query(ExchangeLog).filter(ExchangeLog.workspace_id == ws.id).all()
    assert logs and all(l.summary.startswith("VAT checks") for l in logs)
    # A later view answered from CamDX's cache makes no request: the logged ones stand in
    sources = vat_refund._sources(db, ws.id, [])
    assert {x["service"] for x in sources} == {l.service for l in logs if l.ok}


def test_owner_only_and_needs_company_tin(client, db, camdx, team):
    owner, member, ws = team
    assert get_vat(client, member).status_code == 403
    ws.company_tin = ""
    db.commit()
    res = get_vat(client, owner)
    assert res.status_code == 409 and "TIN" in res.json()["detail"]


def test_camdx_down_or_off(client, monkeypatch, camdx, team, books):
    owner, _, _ = team
    camdx.down = True
    assert get_vat(client, owner).status_code == 502
    monkeypatch.setattr(settings, "CAMDX_ENABLED", False)
    assert get_vat(client, owner).status_code == 503


def test_bad_period(client, camdx, team):
    owner, _, _ = team
    assert get_vat(client, owner, "2026-13").status_code == 400


# ---------------------------------------------------------------------------
# Filing
# ---------------------------------------------------------------------------

def file(client, user, choice, period="2026-11"):
    return client.post(f"/api/camdx/vat/{period}/file", headers=auth_headers(user), json={"choice": choice})


def set_basis(client, user, basis):
    return client.post("/api/camdx/vat/basis", headers=auth_headers(user), json={"basis": basis})


def test_no_refund_before_it_is_allowed(client, db, camdx, team, books):
    owner, member, ws = team
    res = file(client, owner, "REFUND")      # first month of credit, not an exporter
    assert res.status_code == 400 and "Credit month 1 of 4" in res.json()["detail"]
    assert db.query(VatReturn).count() == 0
    assert set_basis(client, member, "EXPORTER").status_code == 403
    assert set_basis(client, owner, "SHOP").status_code == 422
    assert set_basis(client, owner, "QIP").status_code == 200
    refund = get_vat(client, owner).json()["refund"]
    assert refund["eligible"] is True and refund["basis"] == "QIP"
    assert set_basis(client, owner, None).status_code == 200
    assert get_vat(client, owner).json()["refund"]["eligible"] is False


def test_refund_after_more_than_three_months_of_credit(client, db, camdx, team, books):
    owner, _, ws = team
    for p in ("2026-08", "2026-09", "2026-10"):
        db.add(VatReturn(workspace_id=ws.id, period=p, choice="CARRY_FORWARD", status="FILED",
                         boxes=json.dumps({"18": 500}), lines="[]", filed_by_id=owner.id))
    db.commit()
    refund = get_vat(client, owner).json()["refund"]
    assert refund["eligible"] and refund["creditMonths"] == 4 and refund["creditSince"] == "2026-08"
    assert refund["eligibleFrom"] == "2026-11" and refund["askBy"] == "2027-10"
    res = file(client, owner, "REFUND")
    assert res.status_code == 200 and res.json()["filed"]["boxes"]["17"] == 1500    # 500 carried in + 1,000


def test_refund_claim_is_submitted_simulated(client, db, camdx, team, books):
    owner, member, ws = team
    assert file(client, member, "REFUND").status_code == 403
    set_basis(client, owner, "EXPORTER")
    res = file(client, owner, "REFUND")
    assert res.status_code == 200, res.text
    filed = res.json()["filed"]
    assert filed["status"] == "SUBMITTED" and filed["reference"].startswith("SIM-VAT-202611-")
    assert filed["boxes"]["17"] == 1000 and filed["boxes"]["18"] == 0
    assert filed["decisionDue"] == vat_refund.add_working_days(TODAY, 40).isoformat()
    assert [l["ref"] for l in filed["lines"]] == ["DOC-0201"]
    assert filed["lines"][0]["result"] == "accepted"
    held = {h["ref"] for h in filed["result"]["held"]}
    assert "DOC-0202" in held and "DOC-0209" in held and "DOC-0201" not in held

    view = get_vat(client, owner).json()
    assert view["filed"]["reference"] == filed["reference"] and view["boxes"]["17"] == 1000
    assert file(client, owner, "REFUND").status_code == 409      # already filed

    res = client.post("/api/camdx/vat/2026-11/withdraw", headers=auth_headers(owner))
    assert res.status_code == 200 and db.query(VatReturn).count() == 0


def test_no_refund_without_credit(client, camdx, team):
    owner, _, _ = team
    res = file(client, owner, "REFUND")     # no purchases: sales VAT 1,000 to pay
    assert res.status_code == 400 and "nothing to refund" in res.json()["detail"]
    assert file(client, owner, "SOMETHING").status_code == 422


def test_carried_credit_feeds_next_month(client, db, camdx, team, books):
    owner, _, _ = team
    assert file(client, owner, "CARRY_FORWARD").json()["filed"]["boxes"]["18"] == 1000
    dec = get_vat(client, owner, "2026-12").json()
    assert dec["boxes"]["05"] == 1000 and dec["boxes"]["11"] == 1000
    assert file(client, owner, "CARRY_FORWARD", "2026-12").status_code == 200
    res = client.post("/api/camdx/vat/2026-11/withdraw", headers=auth_headers(owner))
    assert res.status_code == 409   # December uses November's credit


def test_reminder_after_months_of_credit(client, db, camdx, team, books):
    owner, _, ws = team
    for p in ("2026-08", "2026-09", "2026-10"):
        db.add(VatReturn(workspace_id=ws.id, period=p, choice="CARRY_FORWARD", status="FILED",
                         boxes=json.dumps({"18": 500}), lines="[]", filed_by_id=owner.id))
    db.commit()
    body = get_vat(client, owner).json()
    assert body["boxes"]["05"] == 500
    assert any("4 months in a row: you can ask GDT for a refund" in r["message"] for r in body["reminders"])


def test_fixed_asset_flag(client, camdx, team, books):
    owner, member, _ = team
    rid = books["good"].id
    url = f"/api/camdx/vat/lines/{rid}"
    assert client.post(url, headers=auth_headers(member), json={"fixedAsset": True}).status_code == 403
    assert client.post(url, headers=auth_headers(owner), json={"fixedAsset": True}).status_code == 200
    assert by_ref(get_vat(client, owner).json())["DOC-0201"]["fixedAsset"] is True
    assert client.post(f"/api/camdx/vat/lines/{books['income'].id}", headers=auth_headers(owner),
                       json={"fixedAsset": True}).status_code == 404


def test_refund_pack(client, camdx, team, books):
    owner, _, _ = team
    set_basis(client, owner, "EXPORTER")
    file(client, owner, "REFUND")
    res = client.get("/api/camdx/vat/2026-11/pack", headers=auth_headers(owner))
    assert res.status_code == 200
    assert "VAT_refund_pack_2026-11" in res.headers["content-disposition"]
    wb = load_workbook(io.BytesIO(res.content))
    assert wb.sheetnames == ["VAT 200", "GDT pre-review", "Box 20", "Box 21", "Box 22", "Checks", "Held back", "Checklist",
                             "Cover letter"]
    form = {r[1]: r[2] for r in wb["VAT 200"].iter_rows(values_only=True) if r[1]}
    assert form["TIN"] == "TIN-0001" and form["Period covered by this return"] == "From 01/11/2026 to 30/11/2026"
    assert form["Name of Enterprise"] == "Samdech Sothearos handicraft workshop"
    assert form["Reference No."].startswith("SIM-VAT-")
    amounts = {r[3]: r[4] for r in wb["VAT 200"].iter_rows(values_only=True) if r[3]}
    assert amounts["08"] == 2000 and amounts["17"] == 1000 and amounts["18"] == "NIL"
    box20 = list(wb["Box 20"].iter_rows(min_row=5, values_only=True))
    assert box20[0][4] == "DOC-0201" and box20[0][7] == 2000
    box21 = list(wb["Box 21"].iter_rows(min_row=5, values_only=True))
    assert box21[0][1] == "Total" and box21[0][6] == 0     # no customs declarations in the sandbox
    box22 = list(wb["Box 22"].iter_rows(min_row=5, values_only=True))
    assert box22[0][4] == "DOC-0301" and box22[0][3] == 10000
    review = [r for r in wb["GDT pre-review"].iter_rows(values_only=True)]
    facts = {r[0]: r[1] for r in review if r[0]}
    assert facts["Matched on all five GDT checks"] == "1 of 1" and facts["Left for manual review"] == 0
    row = next(r for r in review if r[0] == "DOC-0201")
    assert row[2] == "TIN-0002" and all(str(c).startswith("✅") for c in row[6:11])
    letter = " ".join(str(r[0]) for r in wb["Cover letter"].iter_rows(values_only=True) if r[0])
    assert "as an exporter" in letter and "1,000 riel" in letter


def test_pack_without_refund_request(client, camdx, team, books):
    owner, _, _ = team
    wb = load_workbook(io.BytesIO(client.get("/api/camdx/vat/2026-11/pack", headers=auth_headers(owner)).content))
    letter = " ".join(str(r[0]) for r in wb["Cover letter"].iter_rows(values_only=True) if r[0])
    assert letter.startswith("No refund request this month") and "carried forward (box 18): 1,000 riel" in letter
    amounts = {r[3]: r[4] for r in wb["VAT 200"].iter_rows(values_only=True) if r[3]}
    assert amounts["17"] == "NIL" and amounts["18"] == 1000


# ---------------------------------------------------------------------------
# Small rules
# ---------------------------------------------------------------------------

def test_period_and_working_days():
    assert vat_refund.shift_period("2026-12", 1) == "2027-01"
    assert vat_refund.shift_period("2026-01", -1) == "2025-12"
    assert vat_refund.due_date("2026-12") == date(2027, 1, 25)
    assert vat_refund.due_date("2026-12", efiling=False) == date(2027, 1, 20)


def test_refund_eligibility_rules():
    e = vat_refund.refund_eligibility
    assert e("2026-11", 0, 0, None, 0)["eligible"] is False                    # no credit
    assert e("2026-11", 100, 2, None, 0)["eligible"] is False                  # month 3 of 4
    assert e("2026-11", 100, 3, None, 0)["eligible"] is True                   # more than three months
    assert e("2026-11", 100, 0, "EXPORTER", 0)["eligible"] is True
    assert e("2026-11", 100, 0, None, 5000)["basis"] == "EXPORTER"            # exports this month
    late = e("2026-11", 100, 16, None, 0)                                     # eligible since 2025-10
    assert late["eligible"] and late["late"] and late["askBy"] == "2026-09"
    assert e("2026-11", 100, 36, None, 0)["eligible"] is False                 # older than three years
    assert vat_refund.add_working_days(date(2026, 12, 11), 1) == date(2026, 12, 14)   # Friday → Monday


def test_reader_document_type():
    assert gemini_ocr._doc_type("TAX_INVOICE") == "tax_invoice"
    assert gemini_ocr._doc_type("bill") == ""
