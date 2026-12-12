"""
CamDX data beyond the supplier check: books from GDT e-invoices, the fair-price check and
the credit passport with its grants. CamDX is faked with records shaped like the sandbox's
(paging, filters, Bearer token); nothing reaches the internet.

The company under test is Phum Pir wholesale trading (TIN-0004, ORGANIZATION-0017).
"""
from datetime import date, datetime, timedelta

import httpx
import pytest

from app.config import settings
from app.models.entities import DataGrant, ExchangeLog, Receipt
from app.services import camdx_client, credit_passport, market_prices
from app.services.camdx_client import CamdxClient
from tests.conftest import auth_headers

TODAY = date(2026, 12, 12)
US, SAMDECH, GUESTHOUSE, MINIMART = "ORGANIZATION-0017", "ORGANIZATION-0014", "ORGANIZATION-0015", "ORGANIZATION-0018"


def org(i, name, kind="BUSINESS", area="GEO-AREA-0003"):
    return {"id": i, "legal_name": name, "kind": kind, "status": "ACTIVE", "area_id": area,
            "source_owner_id": "ORGANIZATION-0010"}


def doc(i, ref, supplier, buyer, lines, vat=0, kind="INVOICE", day="2026-11-20"):
    net = sum(q * p for _, q, p in lines)
    return {"id": i, "document_type": kind, "document_ref": ref, "supplier_id": supplier, "buyer_id": buyer,
            "issued_on": day, "currency": "KHR", "status": "VERIFIED", "verification_authority_id": supplier,
            "lines": [{"line_no": n + 1, "description": d, "quantity": q, "unit_price": str(p), "net_amount": str(q * p)}
                      for n, (d, q, p) in enumerate(lines)],
            "net_amount": str(net), "tax_amount": str(vat), "total_amount": str(net + vat)}


DATA = {
    "/moc/open-api/v1/organizations": [
        org("ORGANIZATION-0011", "General Department of Taxation", "GOVERNMENT"),
        org(SAMDECH, "Samdech Sothearos handicraft workshop"),
        org(GUESTHOUSE, "Tuol Tumpung guesthouse"),
        org(US, "Phum Pir wholesale trading"),
        org(MINIMART, "Phum Pir mini mart"),
    ],
    "/mef/open-api/v1/tax-registrations": [
        {"id": "TAX-REGISTRATION-0001", "organization_id": SAMDECH, "tin": "TIN-0001", "status": "ACTIVE"},
        {"id": "TAX-REGISTRATION-0002", "organization_id": GUESTHOUSE, "tin": "TIN-0002", "status": "ACTIVE"},
        {"id": "TAX-REGISTRATION-0003", "organization_id": MINIMART, "tin": "TIN-0003", "status": "ACTIVE"},
        {"id": "TAX-REGISTRATION-0004", "organization_id": US, "tin": "TIN-0004", "status": "ACTIVE"},
    ],
    "/mef/open-api/v1/commercial-documents": [
        # Other businesses buying lacquer boxes: the market price (median 3,050).
        doc("CD-1", "DOC-0102", SAMDECH, GUESTHOUSE, [("Lacquer box", 2, 3100)]),
        doc("CD-5", "DOC-0150", SAMDECH, MINIMART, [("Lacquer box", 1, 3000)]),
        # Our purchases.
        doc("CD-2", "DOC-0134", SAMDECH, US, [("Lacquer box", 2, 4000)], vat=800),       # filed by Samdech: VAT claimable
        doc("CD-9", "DOC-0170", GUESTHOUSE, US, [("Rattan baskets", 2, 2500)]),           # not made by the recalled maker
        doc("CD-10", "DOC-0171", SAMDECH, US, [("Rattan basket", 1, 2700)], day="2026-11-25"),  # recalled maker
        doc("CD-8", "DOC-0180", SAMDECH, US, [("Lacquer box", 5, 3000)], kind="PURCHASE_ORDER"),  # not an invoice
        # Our sales.
        doc("CD-6", "DOC-0160", US, GUESTHOUSE, [("Household goods", 1, 63000)], vat=6300),
        doc("CD-7", "DOC-0161", US, MINIMART, [("Household goods", 1, 25000)]),
    ],
    "/mef/open-api/v1/tax-submissions": [
        {"id": "TS-1", "organization_id": SAMDECH, "document_ids": ["CD-2"], "period": "2026-11", "direction": "SALE",
         "status": "SUBMITTED"},
        {"id": "TS-2", "organization_id": US, "document_ids": ["CD-6"], "period": "2026-11", "direction": "SALE",
         "status": "SUBMITTED"},
    ],
    "/mef/open-api/v1/patents": [
        {"id": "PATENT-1", "company_single_id": SAMDECH, "tin": "TIN-0001", "patent_year": 2026,
         "valid_until": "2026-12-31", "status": "ACTIVE"},
        {"id": "PATENT-2", "company_single_id": US, "tin": "TIN-0004", "patent_year": 2026,
         "valid_until": "2026-12-31", "status": "ACTIVE", "main_business_activity": "4690"},
        {"id": "PATENT-3", "company_single_id": GUESTHOUSE, "tin": "TIN-0002", "patent_year": 2025,
         "valid_until": "2025-12-31", "status": "EXPIRED"},
    ],
    "/misti/open-api/v1/products": [
        {"id": "PRODUCT-0001", "product_name": "Rattan basket", "manufacturer_id": SAMDECH, "product_code": "PROD-0001"},
        {"id": "PRODUCT-0002", "product_name": "Lacquer box", "manufacturer_id": SAMDECH, "product_code": "PROD-0002"},
    ],
    "/misti/open-api/v1/product-batches": [{"id": "PRODUCT-BATCH-0001", "product_id": "PRODUCT-0001",
                                            "batch_ref": "BATCH-0001", "status": "RECALLED"}],
    "/misti/open-api/v1/inspection-notices": [
        {"id": "INSPECTION-NOTICE-0001", "product_id": "PRODUCT-0001", "batch_id": "PRODUCT-BATCH-0001",
         "notice_type": "RECALL", "issued_on": "2026-12-02", "status": "OPEN"},
    ],
    "/misti/open-api/v1/licenses": [
        {"id": "LIC-M1", "holder_type": "ORGANIZATION", "holder_id": US, "license_type": "OTHER",
         "license_number": "MISTI-77", "expiry_date": "2027-06-30", "status": "ACTIVE"},
    ],
    "/mot/open-api/v1/licenses": [],
    "/moc/open-api/v1/service-applications": [],
    "/mop/open-api/v1/geo-areas": [{"id": "GEO-AREA-0003", "code": "AREA-0003", "name_en": "Tonle Basak"}],
}


class FakeCamdx:
    """Serves DATA like the sandbox: Bearer token, paging, equality filters."""

    def __init__(self):
        self.calls = []
        self.down = False

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        if self.down:
            raise httpx.ConnectTimeout("down", request=request)
        if request.headers.get("authorization") != "Bearer test-token":
            return httpx.Response(401, json={"code": 401})
        params = dict(request.url.params)
        limit, offset = int(params.pop("limit")), int(params.pop("offset"))
        rows = [r for r in DATA[request.url.path] if all(str(r.get(k)) == v for k, v in params.items())]
        return httpx.Response(200, json={"items": rows[offset:offset + limit], "total": len(rows),
                                         "limit": limit, "offset": offset},
                              headers={"x-correlation-id": f"corr-{len(self.calls)}"})


@pytest.fixture
def camdx(monkeypatch):
    fake = FakeCamdx()
    monkeypatch.setattr(settings, "CAMDX_ENABLED", True)
    monkeypatch.setattr(settings, "CAMDX_API_TOKEN", "test-token")
    monkeypatch.setattr(camdx_client, "_client",
                        CamdxClient("https://camdx.test", "test-token", 5, 0, transport=httpx.MockTransport(fake)))
    monkeypatch.setattr(market_prices, "today_kh", lambda: TODAY)
    monkeypatch.setattr(credit_passport, "today_kh", lambda: TODAY)
    return fake


@pytest.fixture
def team(db, make_user, make_workspace):
    owner = make_user("owner@phumpir.test")
    ws = make_workspace("Phum Pir wholesale", owner)
    ws.company_tin = "TIN-0004"
    db.commit()
    member = make_user("member@phumpir.test", "MEMBER", ws)
    return owner, member, ws


def get(client, user, path):
    return client.get(f"/api/camdx/{path}", headers=auth_headers(user))


def post(client, user, path, body=None):
    return client.post(f"/api/camdx/{path}", headers=auth_headers(user), json=body or {})


# ---------------------------------------------------------------------------
# Books from GDT e-invoices
# ---------------------------------------------------------------------------

def test_invoices_to_and_from_the_company_are_listed_with_what_is_missing(client, db, team, camdx):
    owner, _, ws = team
    res = get(client, owner, "invoices")
    assert res.status_code == 200, res.text
    body = res.json()
    assert body["company"]["name"] == "Phum Pir wholesale trading"
    assert [p["id"] for p in body["purchases"]] == ["CD-10", "CD-9", "CD-2"]  # newest first, no purchase order
    assert {s["id"] for s in body["sales"]} == {"CD-6", "CD-7"}

    lacquer = next(p for p in body["purchases"] if p["id"] == "CD-2")
    assert lacquer["counterparty"] == {"id": SAMDECH, "name": "Samdech Sothearos handicraft workshop", "tin": "TIN-0001"}
    assert lacquer["vat"] == 800 and lacquer["total"] == 8800
    assert lacquer["filed"] == {"period": "2026-11", "status": "SUBMITTED"}
    assert lacquer["lines"] == [{"name": "Lacquer box", "qty": 2, "unitPrice": 4000, "total": 8000}]

    s = body["summary"]
    assert s["purchasesMissing"] == 3
    assert s["vatToClaim"] == 800  # only the invoice its supplier declared
    assert s["salesNotFiled"] == 1 and s["salesMissing"] == 2
    assert db.query(ExchangeLog).filter(ExchangeLog.workspace_id == ws.id).count() >= 4


def test_adding_invoices_makes_pending_receipts_once(client, db, team, camdx):
    owner, _, ws = team
    res = post(client, owner, "invoices/add", {"ids": ["CD-2", "CD-6", "CD-1"]})
    assert res.status_code == 200, res.text
    body = res.json()
    assert len(body["created"]) == 2
    assert body["skipped"] == [{"id": "CD-1", "reason": "Not an invoice to or from your company."}]

    purchase = db.query(Receipt).filter_by(gdt_document_id="CD-2").one()
    assert (purchase.status, purchase.type, purchase.payee, purchase.vendor_tin, purchase.receipt_no) == \
        ("PENDING", "EXPENSE", "Samdech Sothearos handicraft workshop", "TIN-0001", "DOC-0134")
    assert (purchase.total, purchase.vat, purchase.amount_excl_vat, purchase.currency) == (8800, 800, 8000, "KHR")
    assert purchase.date == "2026-11-20" and purchase.claimant_id == owner.id
    assert purchase.tin_status == "verified"  # the supplier check ran
    sale = db.query(Receipt).filter_by(gdt_document_id="CD-6").one()
    assert sale.type == "INCOME" and sale.payee == "Tuol Tumpung guesthouse"

    again = post(client, owner, "invoices/add", {"ids": ["CD-2"]}).json()
    assert again["created"] == [] and again["skipped"][0]["reason"] == "Already in your books."

    listed = get(client, owner, "invoices").json()
    cd2 = next(p for p in listed["purchases"] if p["id"] == "CD-2")
    assert cd2["inBooks"]["linked"] is True and cd2["inBooks"]["status"] == "PENDING"
    assert listed["summary"]["vatToClaim"] == 0

    receipts = client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]
    assert {r["gdtDocumentId"] for r in receipts} == {"CD-2", "CD-6"}


def test_a_scanned_paper_copy_counts_as_in_the_books(client, db, team, camdx):
    owner, _, ws = team
    db.add(Receipt(workspace_id=ws.id, claimant_id=owner.id, status="APPROVED", date="2026-11-25", payee="Samdech",
                   receipt_no="doc-0171", currency="KHR", total=2700, total_base_equiv=2700))
    db.commit()
    p = next(x for x in get(client, owner, "invoices").json()["purchases"] if x["id"] == "CD-10")
    assert p["inBooks"]["status"] == "APPROVED" and p["inBooks"]["linked"] is False
    assert post(client, owner, "invoices/add", {"ids": ["CD-10"]}).json()["created"] == []


def test_only_owners_with_a_company_tin_and_camdx_on(client, db, team, camdx, monkeypatch):
    owner, member, ws = team
    assert get(client, member, "invoices").status_code == 403
    assert post(client, member, "invoices/add", {"ids": ["CD-2"]}).status_code == 403

    ws.company_tin = ""
    db.commit()
    res = get(client, owner, "invoices")
    assert res.status_code == 409 and "TIN in Settings" in res.json()["detail"]
    ws.company_tin = "TIN-9999"
    db.commit()
    assert "No business is registered" in get(client, owner, "invoices").json()["detail"]

    ws.company_tin = "TIN-0004"
    db.commit()
    camdx.down = True
    assert get(client, owner, "invoices").status_code == 502
    monkeypatch.setattr(settings, "CAMDX_ENABLED", False)
    assert get(client, owner, "prices").status_code == 503


# ---------------------------------------------------------------------------
# Fair-price check
# ---------------------------------------------------------------------------

def test_prices_compare_with_other_businesses_and_flag_a_recall_from_your_supplier(client, team, camdx):
    owner, _, _ = team
    res = get(client, owner, "prices")
    assert res.status_code == 200, res.text
    items = res.json()["items"]

    lacquer = next(i for i in items if i["documentId"] == "CD-2")
    assert lacquer["market"] == {"median": 3050, "min": 3000, "max": 3100, "n": 2}
    assert lacquer["verdict"] == "above" and lacquer["diffPct"] == 31.1
    assert lacquer["overpaid"] == 1900  # (4,000 − 3,050) × 2
    seller = lacquer["sellers"][0]
    assert seller["name"] == "Samdech Sothearos handicraft workshop" and seller["patent"]["status"] == "active"
    assert seller["area"] == "Tonle Basak" and seller["yours"] is True
    assert lacquer["makers"][0]["productCode"] == "PROD-0002"

    from_maker = next(i for i in items if i["documentId"] == "CD-10")
    assert from_maker["recall"]["type"] == "RECALL" and from_maker["recall"]["batch"] == "BATCH-0001"
    assert from_maker["recall"]["afterPurchase"] is True
    from_guesthouse = next(i for i in items if i["documentId"] == "CD-9")
    assert from_guesthouse["recall"] is None  # a rattan basket, but not bought from the recalled maker
    assert from_guesthouse["verdict"] is None  # too few other prices for a verdict

    s = res.json()["summary"]
    assert (s["above"], s["overpaid"], s["recalls"]) == (1, 1900, 1)


def test_scanned_receipt_items_are_compared_too_in_riel(client, db, team, camdx):
    owner, _, ws = team
    import json
    db.add(Receipt(workspace_id=ws.id, claimant_id=owner.id, status="APPROVED", type="EXPENSE", date="2026-12-01",
                   payee="Corner shop", currency="USD", rate=4000, total=1.5, total_base_equiv=6000,
                   raw_extracted_json=json.dumps({"items": [{"name": "Lacquer boxes", "qty": 2, "unitPrice": 0.75,
                                                             "total": 1.5}]})))
    db.commit()
    item = next(i for i in get(client, owner, "prices").json()["items"] if i["source"] == "receipt")
    assert item["unit"] == 3000 and item["verdict"] == "fair" and item["recall"] is None


# ---------------------------------------------------------------------------
# Credit passport and grants
# ---------------------------------------------------------------------------

def test_the_passport_preview_shows_every_section(client, db, team, camdx):
    owner, _, ws = team
    post(client, owner, "invoices/add", {"ids": ["CD-2"]})
    rec = db.query(Receipt).filter_by(gdt_document_id="CD-2").one()
    rec.status = "APPROVED"
    db.commit()

    res = get(client, owner, "passport")
    assert res.status_code == 200, res.text
    p = res.json()["passport"]
    assert p["identity"]["area"] == "Tonle Basak" and p["identity"]["taxStatus"] == "ACTIVE"
    assert p["compliance"]["patent"]["daysLeft"] == 19
    assert p["compliance"]["licences"] == [{"type": "OTHER", "number": "MISTI-77", "status": "ACTIVE",
                                            "expires": "2027-06-30", "issuer": "Ministry of Industry"}]
    assert p["sales"]["months"] == [{"month": "2026-11", "invoices": 1, "total": 69300, "vat": 6300}]
    assert p["purchases"]["months"][0]["invoices"] == 3
    assert p["books"]["verifiedShare"] == 1.0
    assert {"level": "warning", "text": "Business patent expires in 19 days"} in p["signals"]


def _grant(client, owner, **kw):
    body = {"consumerId": "bank-acleda", "consumerName": "ACLEDA Bank", "purpose": "Loan application",
            "scope": ["identity", "sales"], "days": 30, **kw}
    res = post(client, owner, "grants", body)
    assert res.status_code == 200, res.text
    return res.json()


def _ask(client, secret, member="BANK-ACLEDA", tin="TIN-0004"):
    return client.get("/camdx/provider/credit-passport", params={"tin": tin},
                      headers={"X-Road-Client": member, "Authorization": f"Bearer {secret}"})


def test_a_lender_reads_only_what_was_granted_until_it_is_revoked(client, db, team, camdx):
    owner, _, ws = team
    g = _grant(client, owner)
    assert g["secret"].startswith("kdx_") and g["grant"]["consumerId"] == "BANK-ACLEDA"
    assert db.query(DataGrant).one().secret_hash != g["secret"]  # only a hash is kept

    res = _ask(client, g["secret"])
    assert res.status_code == 200, res.text
    body = res.json()
    assert set(body) >= {"identity", "sales", "signals"} and "books" not in body and "purchases" not in body
    assert body["company"] == {"tin": "TIN-0004", "name": "Phum Pir wholesale trading"}

    assert _ask(client, g["secret"], member="BANK-OTHER").status_code == 403
    assert _ask(client, g["secret"], tin="TIN-0001").status_code == 403
    assert _ask(client, "kdx_made-up").status_code == 403

    revoked = post(client, owner, f"grants/{g['grant']['id']}/revoke")
    assert revoked.json()["grant"]["state"] == "revoked"
    assert _ask(client, g["secret"]).status_code == 403

    grants = get(client, owner, "passport").json()["grants"]
    log = grants[0]["accesses"]
    assert [a["ok"] for a in log] == [False, False, False, True]  # newest first; the unknown secret isn't theirs
    assert "grant revoked" in log[0]["summary"]


def test_an_expired_grant_is_refused(client, db, team, camdx):
    owner, _, _ = team
    g = _grant(client, owner)
    row = db.query(DataGrant).one()
    row.expires_at = datetime.utcnow() - timedelta(minutes=1)
    db.commit()
    assert _ask(client, g["secret"]).status_code == 403


def test_with_camdx_down_the_lender_gets_nothing_partial(client, team, camdx):
    owner, _, _ = team
    g = _grant(client, owner)
    camdx.down = True
    res = _ask(client, g["secret"])
    assert res.status_code == 503 and "identity" not in res.json()


def test_grants_need_an_owner_and_sensible_terms(client, team, camdx):
    owner, member, _ = team
    body = {"consumerId": "BANK-X", "consumerName": "X Bank", "scope": ["sales"], "days": 30}
    assert post(client, member, "grants", body).status_code == 403
    assert post(client, owner, "grants", {**body, "days": 365}).status_code == 400
    assert post(client, owner, "grants", {**body, "scope": ["photos"]}).status_code == 400
    assert post(client, member, "grants/whatever/revoke").status_code == 403
    assert post(client, owner, "grants/whatever/revoke").status_code == 404
