"""
Form VAT 200, filled in: the preview (fields and where they go), the owner's edits (kept
per month, only what differs, locked once filed), the checks on the form's arithmetic, and
the PDF. CamDX is faked as in test_vat_refund.
"""
import re
import zlib

from app.models.entities import VatFormEdit
from app.services import vat_form
from tests.conftest import auth_headers
from tests.test_vat_refund import books, camdx, file, set_basis, team  # noqa: F401 (fixtures and helpers)

URL = "/api/camdx/vat/2026-11/form"


def get_form(client, user):
    return client.get(URL, headers=auth_headers(user))


def save(client, user, fields):
    return client.post(URL, headers=auth_headers(user), json={"fields": fields})


def test_form_preview(client, camdx, team, books):
    owner, member, _ = team
    assert get_form(client, member).status_code == 403
    res = get_form(client, owner)
    assert res.status_code == 200, res.text
    form = res.json()
    f = form["fields"]
    assert f["tin"] == "TIN-0001" and (f["from_dd"], f["to_dd"], f["to_mm"], f["to_yyyy"]) == ("01", "30", "11", "2026")
    assert f["name"] == "Samdech Sothearos handicraft workshop"
    assert (f["house"], f["street"], f["sangkat"], f["district"], f["municipality"]) == \
        ("140", "Preah Norodom Blvd", "Tonle Basak", "Chamkar Mon", "Phnom Penh")
    # One month of credit: carried forward (box 18), no refund (box 17)
    assert f["box_08"] == "2,000" and f["box_17"] == "NIL" and f["box_18"] == "1,000"
    assert form["choice"] == "CARRY_FORWARD"
    assert (f["b20_0_inv"], f["b20_0_tin"], f["b20_0_value"]) == ("DOC-0201", "TIN-0002", "20,000")
    assert f["b22_0_gvalue"] == "10,000"
    assert form["pages"] == 2 and form["pageImages"] == ["/vat200/page-1.jpg", "/vat200/page-2.jpg"]
    assert form["totals"]["b20_value"] == 20000 and form["edited"] == []
    assert [c for c in form["checks"] if c["level"] == "error"] == []
    keys = {x["key"] for x in form["layout"]}
    assert {"tin", "box_05", "box_18", "filed_yyyy", "b20_9_value", "b21_0_customs", "b22_9_svalue"} <= keys
    assert form["filename"] == "Form_VAT200_TIN-0001_2026-11.pdf"


def test_edits_are_kept_and_checked(client, db, camdx, team, books):
    owner, member, ws = team
    assert save(client, member, {"village": "Phum 1"}).status_code == 403
    res = save(client, owner, {"village": "Phum 1", "box_08": "2,500", "tin": "TIN-0001", "nope": "x"})
    assert res.status_code == 400 and "Not a field" in res.json()["detail"]

    res = save(client, owner, {"village": "Phum 1", "box_08": "2,500", "tin": "TIN-0001"})
    assert res.status_code == 200, res.text
    form = res.json()
    assert form["edited"] == ["box_08", "village"]               # the unchanged TIN isn't stored
    row = db.query(VatFormEdit).filter_by(workspace_id=ws.id, period="2026-11").one()
    assert set(vat_form.json.loads(row.fields)) == {"box_08", "village"}
    messages = " ".join(c["message"] for c in form["checks"])
    assert "Box 11 should be 05 + 08 + 10 = 2,500" in messages
    assert "Box 08 isn't 10% of box 07" in messages
    assert "Box 08 changed from 2,000 (Komnottra's figure) to 2,500" in messages

    form = save(client, owner, {"box_17": "1,000", "box_18": "NIL", "b20_3_desc": "Kiln", "name": "សហគ្រាស"}).json()
    messages = " ".join(c["message"] for c in form["checks"])
    assert "Box 17 asks for a refund this month can't ask for" in messages
    assert "can't be printed in the PDF" in messages and "village" not in form["edited"]   # each save is the whole set

    assert save(client, owner, {}).json()["edited"] == []          # back to Komnottra's figures
    assert db.query(VatFormEdit).count() == 0


def test_more_rows_add_an_annex_sheet(client, camdx, team, books):
    owner, _, _ = team
    form = save(client, owner, {"b21_12_desc": "Rattan baskets", "b21_12_value": "5,000"}).json()
    assert form["pages"] == 3 and form["totals"]["b21_value"] == 5000
    assert any("Box 21 lists 5,000 of exports; box 13 says NIL" in c["message"] for c in form["checks"])
    assert save(client, owner, {"b21_99_desc": "too far"}).status_code == 400


def test_pdf(client, camdx, team, books):
    owner, member, _ = team
    save(client, owner, {"village": "Phum 1", "filed_dd": "20"})
    assert client.get(URL + "/pdf", headers=auth_headers(member)).status_code == 403
    res = client.get(URL + "/pdf", headers=auth_headers(owner))
    assert res.status_code == 200 and res.headers["content-type"] == "application/pdf"
    assert 'filename="Form_VAT200_TIN-0001_2026-11.pdf"' in res.headers["content-disposition"]
    pdf = res.content
    assert pdf.startswith(b"%PDF-1.4") and pdf.rstrip().endswith(b"%%EOF")
    assert pdf.count(b"/Type /Page ") == 2 and b"/BaseFont /Times-Roman" in pdf
    # Every content stream inflates, and the text is in it
    text = b"".join(zlib.decompress(m) for m in re.findall(rb"/FlateDecode >>\nstream\n(.*?)\nendstream", pdf, re.S))
    for needed in (b"(Samdech Sothearos handicraft workshop) Tj", b"(Phum 1) Tj", b"(DOC-0201) Tj", b"(1,000) Tj",
                   b"(2) Tj", b"(0) Tj"):
        assert needed in text, needed
    # The xref points at each object
    xref = int(pdf.rsplit(b"startxref\n", 1)[1].split(b"\n")[0])
    offsets = [int(x[:10]) for x in pdf[xref:].split(b"\n")[3:] if re.match(rb"^\d{10} 00000 n", x)]
    assert all(pdf[o:].split(b" ", 1)[0].isdigit() and b" 0 obj" in pdf[o:o + 20] for o in offsets)


def test_form_locks_when_filed(client, camdx, team, books):
    owner, _, _ = team
    save(client, owner, {"village": "Phum 1"})
    set_basis(client, owner, "EXPORTER")
    assert file(client, owner, "REFUND").status_code == 200
    form = get_form(client, owner).json()
    assert form["locked"] and form["choice"] == "REFUND" and form["edited"] == []
    assert form["fields"]["box_17"] == "1,000" and form["fields"]["box_18"] == "NIL"   # as filed
    res = save(client, owner, {"village": "Phum 2"})
    assert res.status_code == 409 and "Withdraw" in res.json()["detail"]


def test_numbers_and_pdf_text():
    assert vat_form.number("10,000 ៛") == 10000 and vat_form.number("NIL") == 0 and vat_form.number("abc") is None
    assert vat_form._escape(b"a(b)\\c") == b"a\\(b\\)\\\\c"
    assert vat_form._encode("៛") == b"?"
    assert round(vat_form._width(b"100", "r", 10), 2) == 15.0       # Times digits are half an em
