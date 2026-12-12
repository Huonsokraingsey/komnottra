"""
Supplier checks through CamDX: the TIN on a receipt is looked up in the tax registry, the
shop name compared, and the supplier's tourism licence and registration applications noted.
CamDX is always faked here (an httpx MockTransport serving a copy of the sandbox's data);
nothing reaches the internet.
"""
from datetime import date

import httpx
import pytest

from app.config import settings
from app.models.entities import ExchangeLog, Receipt
from app.services import camdx_client
from app.services.camdx_client import CamdxClient, CamdxError
from app.services.supplier_check import check_supplier, names_match, normalize_tin
from tests.conftest import auth_headers, scan

TODAY = date(2026, 12, 12)

ORGS = [
    {"id": "ORGANIZATION-0010", "legal_name": "Ministry of Commerce business registration department",
     "kind": "GOVERNMENT", "status": "ACTIVE"},
    {"id": "ORGANIZATION-0011", "legal_name": "General Department of Taxation", "kind": "GOVERNMENT", "status": "ACTIVE"},
    {"id": "ORGANIZATION-0009", "legal_name": "Ministry of Tourism", "kind": "GOVERNMENT", "status": "ACTIVE"},
    {"id": "ORGANIZATION-0014", "legal_name": "Samdech Sothearos handicraft workshop", "kind": "BUSINESS",
     "status": "ACTIVE", "company_registration_number": "REG-0014", "source_owner_id": "ORGANIZATION-0010"},
    {"id": "ORGANIZATION-0015", "legal_name": "Tuol Tumpung guesthouse", "kind": "BUSINESS", "status": "ACTIVE",
     "company_registration_number": "REG-0015", "source_owner_id": "ORGANIZATION-0010"},
    {"id": "ORGANIZATION-0018", "legal_name": "Phum Pir mini mart", "kind": "BUSINESS", "status": "ACTIVE",
     "company_registration_number": "REG-0018", "source_owner_id": "ORGANIZATION-0010"},
    {"id": "ORGANIZATION-0028", "legal_name": "Tuol Kouk guesthouse", "kind": "BUSINESS", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0010"},
    {"id": "ORGANIZATION-0099", "legal_name": "Closed trading", "kind": "BUSINESS", "status": "INACTIVE",
     "source_owner_id": "ORGANIZATION-0010"},
]
REGISTRATIONS = [
    {"id": "TAX-REGISTRATION-0001", "organization_id": "ORGANIZATION-0014", "tin": "TIN-0001", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0011"},
    {"id": "TAX-REGISTRATION-0002", "organization_id": "ORGANIZATION-0015", "tin": "TIN-0002", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0011"},
    {"id": "TAX-REGISTRATION-0003", "organization_id": "ORGANIZATION-0018", "tin": "TIN-0003", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0011"},
    {"id": "TAX-REGISTRATION-0013", "organization_id": "ORGANIZATION-0028", "tin": "TIN-0013", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0011"},
    {"id": "TAX-REGISTRATION-0090", "organization_id": "ORGANIZATION-0099", "tin": "TIN-0090", "status": "INACTIVE",
     "source_owner_id": "ORGANIZATION-0011"},
]
LICENCES = [
    {"id": "LICENSE-0003", "holder_type": "ORGANIZATION", "holder_id": "ORGANIZATION-0015", "license_type": "TOURISM",
     "license_number": "LIC-0003", "expiry_date": "2027-01-01", "status": "SUSPENDED",
     "source_owner_id": "ORGANIZATION-0009"},
    {"id": "LICENSE-0010", "holder_type": "ORGANIZATION", "holder_id": "ORGANIZATION-0028", "license_type": "TOURISM",
     "license_number": "LIC-0010", "expiry_date": "2027-01-01", "status": "ACTIVE",
     "source_owner_id": "ORGANIZATION-0009"},
]
APPLICATIONS = [
    {"id": "SERVICE-APPLICATION-0007", "related_record_type": "Organization", "related_record_id": "ORGANIZATION-0018",
     "status": "REJECTED", "source_owner_id": "ORGANIZATION-0010"},
    {"id": "SERVICE-APPLICATION-0006", "related_record_type": "Organization", "related_record_id": "ORGANIZATION-0014",
     "status": "SUBMITTED", "source_owner_id": "ORGANIZATION-0010"},
]
ROUTES = {
    "/mef/open-api/v1/tax-registrations": REGISTRATIONS,
    "/moc/open-api/v1/organizations": ORGS,
    "/mot/open-api/v1/licenses": LICENCES,
    "/moc/open-api/v1/service-applications": APPLICATIONS,
}


class FakeCamdx:
    """Serves ROUTES like the sandbox does (paging, Bearer token, correlation id)."""

    def __init__(self, page_size_cap: int = 100, down: bool = False, status: int = 200):
        self.calls = []
        self.page_size_cap = page_size_cap
        self.down = down
        self.status = status

    def __call__(self, request: httpx.Request) -> httpx.Response:
        self.calls.append(request)
        if self.down:
            raise httpx.ConnectTimeout("down", request=request)
        if request.headers.get("authorization") != "Bearer test-token":
            return httpx.Response(401, json={"code": 401, "message": "token"})
        if self.status != 200:
            return httpx.Response(self.status, json={"code": self.status, "message": "nope"},
                                  headers={"x-correlation-id": "err-1"})
        data = ROUTES[request.url.path]
        limit = min(int(request.url.params["limit"]), self.page_size_cap)
        offset = int(request.url.params["offset"])
        return httpx.Response(
            200, json={"items": data[offset:offset + limit], "total": len(data), "limit": limit, "offset": offset},
            headers={"x-correlation-id": f"corr-{len(self.calls)}"},
        )


def make_client(fake: FakeCamdx, cache_seconds: int = 3600) -> CamdxClient:
    return CamdxClient("https://camdx.test", "test-token", 5, cache_seconds, transport=httpx.MockTransport(fake))


@pytest.fixture
def camdx(monkeypatch):
    """CamDX on, answered by a FakeCamdx. Returns the fake (its .calls, .down…)."""
    fake = FakeCamdx()
    monkeypatch.setattr(settings, "CAMDX_ENABLED", True)
    monkeypatch.setattr(settings, "CAMDX_API_TOKEN", "test-token")
    monkeypatch.setattr(camdx_client, "_client", make_client(fake))
    return fake


def check(tin, payee, fake=None):
    result, _ = check_supplier(tin, payee, make_client(fake or FakeCamdx()), today=TODAY)
    return result


def codes(result):
    return [(n["level"], n["code"]) for n in result["notes"]]


# ---------------------------------------------------------------------------
# The check itself
# ---------------------------------------------------------------------------

def test_a_registered_tin_with_the_same_shop_is_verified_by_gdt():
    r = check("TIN-0001", "Samdech Sothearos Handicraft Workshop")
    assert r["status"] == "verified"
    assert r["supplier"] == {"name": "Samdech Sothearos handicraft workshop", "organizationId": "ORGANIZATION-0014",
                             "registrationNumber": "REG-0014"}
    assert r["notes"][0]["source"] == "General Department of Taxation"
    assert r["requestId"] == "corr-1"


def test_tins_are_compared_without_case_or_spaces():
    assert normalize_tin(" tin-0001 ") == "TIN-0001"
    assert check(" tin-0001", "Samdech Sothearos handicraft workshop")["status"] == "verified"


@pytest.mark.parametrize("printed", [
    "Sothearos Handicraft",               # short form on the receipt
    "SAMDECH SOTHEAROS HANDICRAFT WORKSHOP",
    "Samdech Sothearos handicraft workshp",  # OCR dropped a letter
])
def test_short_or_misread_names_still_match(printed):
    assert names_match(printed, "Samdech Sothearos handicraft workshop")


@pytest.mark.parametrize("printed", ["Brown Coffee", "Phum Pir mini mart", "Shop", ""])
def test_another_business_does_not_match(printed):
    assert not names_match(printed, "Samdech Sothearos handicraft workshop")


def test_a_tin_registered_to_another_business_is_a_mismatch():
    r = check("TIN-0001", "Brown Coffee")
    assert r["status"] == "mismatch"
    assert "Samdech Sothearos handicraft workshop" in r["message"] and "Brown Coffee" in r["message"]
    assert codes(r)[0] == ("warning", "tin_mismatch")


def test_an_unknown_tin_is_not_found():
    r = check("TIN-0099", "Anything")
    assert r["status"] == "not_found" and r["supplier"] is None
    assert "TIN-0099" in r["message"] and "General Department of Taxation" in r["message"]


def test_an_inactive_registration_and_business_are_flagged():
    r = check("TIN-0090", "Closed trading")
    assert r["status"] == "inactive"
    assert ("warning", "business_not_active") in codes(r)


def test_no_shop_name_still_verifies_the_tin():
    r = check("TIN-0001", "")
    assert r["status"] == "verified" and "no shop name" in r["message"]


def test_no_tin_is_unverified_without_asking_camdx():
    fake = FakeCamdx()
    r = check("", "Brown Coffee", fake)
    assert r["status"] == "unverified" and fake.calls == []


def test_a_suspended_tourism_licence_is_a_warning_even_when_the_tin_is_fine():
    r = check("TIN-0002", "Tuol Tumpung guesthouse")
    assert r["status"] == "verified"
    assert ("warning", "tourism_licence_suspended") in codes(r)
    note = next(n for n in r["notes"] if n["code"] == "tourism_licence_suspended")
    assert "LIC-0003" in note["message"] and note["source"] == "Ministry of Tourism"


def test_an_active_tourism_licence_is_shown_as_ok():
    r = check("TIN-0013", "Tuol Kouk guesthouse")
    assert ("ok", "tourism_licence_active") in codes(r)


def test_a_licence_past_its_expiry_date_counts_as_expired(monkeypatch):
    result, _ = check_supplier("TIN-0013", "Tuol Kouk guesthouse", make_client(FakeCamdx()), today=date(2027, 2, 1))
    assert ("warning", "tourism_licence_expired") in codes(result)


def test_suppliers_without_a_tourism_licence_get_no_licence_note():
    assert not [c for c in codes(check("TIN-0001", "Samdech Sothearos handicraft workshop")) if "tourism" in c[1]]


def test_a_rejected_registration_application_is_only_an_info_note():
    r = check("TIN-0003", "Phum Pir mini mart")
    assert r["status"] == "verified"
    assert ("info", "registration_application_rejected") in codes(r)
    # Other application states say nothing.
    assert "registration_application_rejected" not in [c for _, c in codes(check("TIN-0001", "Sothearos Handicraft"))]


def test_camdx_down_means_unverified_not_an_error():
    r = check("TIN-0001", "Sothearos Handicraft", FakeCamdx(down=True))
    assert r["status"] == "unverified" and "Try again" in r["message"]


def test_a_refused_token_means_unverified():
    r = check("TIN-0001", "Sothearos Handicraft", FakeCamdx(status=401))
    assert r["status"] == "unverified"


def test_lists_are_read_page_by_page():
    fake = FakeCamdx(page_size_cap=2)
    items = make_client(fake).list_all("/mef/open-api/v1/tax-registrations")
    assert [i["tin"] for i in items] == [r["tin"] for r in REGISTRATIONS]
    assert len(fake.calls) == 3


def test_registries_are_cached_and_cache_hits_are_not_logged_as_calls():
    fake = FakeCamdx()
    client = make_client(fake)
    _, first = check_supplier("TIN-0001", "Sothearos Handicraft", client, today=TODAY)
    _, second = check_supplier("TIN-0002", "Tuol Tumpung guesthouse", client, today=TODAY)
    assert len(first) == 4 and all(e.ok for e in first)
    assert second == [] and len(fake.calls) == 4


def test_failed_calls_are_recorded_for_the_log():
    client = make_client(FakeCamdx(status=500))
    with pytest.raises(CamdxError):
        exchanges = []
        try:
            client.list_all("/mef/open-api/v1/tax-registrations", exchanges=exchanges)
        finally:
            assert [(e.status_code, e.ok, e.request_id) for e in exchanges] == [(500, False, "err-1")]


# ---------------------------------------------------------------------------
# In the app: scanning, editing, retrying
# ---------------------------------------------------------------------------

@pytest.fixture
def team(make_user, make_workspace):
    owner = make_user("owner@co.test")
    ws = make_workspace("Angkor", owner)
    member = make_user("member@co.test", "MEMBER", ws)
    return owner, member, ws


GUESTHOUSE = {"vendor": "Tuol Tumpung Guesthouse", "total": 25, "currency": "USD", "vendorTin": "TIN-0002"}


def _scan(client, user, result=GUESTHOUSE):
    res = scan(client, user, result)
    assert res.status_code == 200, res.text
    return res.json()["draft"]


def test_a_scanned_receipt_is_checked_and_the_call_logged(client, db, team, camdx):
    _, member, ws = team
    draft = _scan(client, member)
    check_ = draft["supplierCheck"]
    assert check_["status"] == "verified"
    assert ("warning", "tourism_licence_suspended") in codes(check_)

    rec = db.query(Receipt).get(draft["id"])
    assert rec.tin_status == "verified" and rec.tin_request_id == "corr-1" and rec.tin_checked_at
    logs = db.query(ExchangeLog).all()
    assert len(logs) == 4
    assert {lg.counterparty for lg in logs} == {"MEF", "MOC", "MOT"}
    assert all(lg.workspace_id == ws.id and lg.direction == "outgoing" and lg.ok for lg in logs)


def test_with_camdx_off_scanning_works_and_nothing_is_checked(client, team):
    _, member, _ = team
    draft = _scan(client, member)
    assert draft["supplierCheck"] is None and draft["payee"] == "Tuol Tumpung Guesthouse"


def test_with_camdx_down_the_scan_is_still_saved(client, db, team, camdx):
    _, member, _ = team
    camdx.down = True
    draft = _scan(client, member)
    assert draft["payee"] == "Tuol Tumpung Guesthouse"
    assert draft["supplierCheck"]["status"] == "unverified"
    assert [lg.ok for lg in db.query(ExchangeLog).all()] == [False]


def test_editing_the_tin_checks_again(client, team, camdx):
    _, member, _ = team
    draft = _scan(client, member)
    res = client.patch(f"/api/receipts/drafts/{draft['id']}", headers=auth_headers(member),
                       json={"vendorTin": "TIN-0099"})
    assert res.json()["draft"]["supplierCheck"]["status"] == "not_found"


def test_editing_other_fields_does_not_check_again(client, team, camdx):
    _, member, _ = team
    draft = _scan(client, member)
    calls = len(camdx.calls)
    camdx_client.get_client().clear_cache()
    client.patch(f"/api/receipts/drafts/{draft['id']}", headers=auth_headers(member), json={"description": "Trip"})
    assert len(camdx.calls) == calls


def test_submitted_receipts_show_their_check_and_recheck_on_edit(client, team, camdx):
    owner, member, _ = team
    draft = _scan(client, member)
    client.post("/api/receipts/drafts/submit", headers=auth_headers(member), json={"ids": [draft["id"]]})
    [r] = client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]
    assert r["supplierCheck"]["status"] == "verified"

    res = client.patch("/api/receipts", headers=auth_headers(owner), json={"id": r["id"], "payee": "Brown Coffee"})
    assert res.status_code == 200, res.text
    [r] = client.get("/api/receipts", headers=auth_headers(owner)).json()["receipts"]
    assert r["supplierCheck"]["status"] == "mismatch"


def test_retry_checks_again_after_camdx_was_down(client, team, camdx):
    _, member, _ = team
    camdx.down = True
    draft = _scan(client, member)
    camdx.down = False
    res = client.post(f"/api/receipts/{draft['id']}/verify", headers=auth_headers(member))
    assert res.status_code == 200, res.text
    assert res.json()["supplierCheck"]["status"] == "verified"


def test_retry_failing_again_says_so(client, team, camdx):
    _, member, _ = team
    camdx.down = True
    draft = _scan(client, member)
    res = client.post(f"/api/receipts/{draft['id']}/verify", headers=auth_headers(member))
    # The check ran and saved "unverified": that's an answer, not a failure.
    assert res.status_code == 200 and res.json()["supplierCheck"]["status"] == "unverified"


def test_someone_elses_draft_cannot_be_checked(client, team, camdx):
    owner, member, _ = team
    draft = _scan(client, member)
    res = client.post(f"/api/receipts/{draft['id']}/verify", headers=auth_headers(owner))
    assert res.status_code == 404


def test_another_workspaces_receipt_cannot_be_checked(client, team, camdx, make_user, make_workspace):
    _, member, _ = team
    draft = _scan(client, member)
    outsider = make_user("x@other.test")
    make_workspace("Other", outsider)
    res = client.post(f"/api/receipts/{draft['id']}/verify", headers=auth_headers(outsider))
    assert res.status_code == 404


def test_retry_with_camdx_off_says_its_off(client, team):
    _, member, _ = team
    draft = _scan(client, member)
    res = client.post(f"/api/receipts/{draft['id']}/verify", headers=auth_headers(member))
    assert res.status_code == 503
