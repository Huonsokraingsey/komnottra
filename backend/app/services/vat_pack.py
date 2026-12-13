"""
The refund pack: one Excel workbook laid out like GDT's Form VAT 200 (Return for Value
Added Tax), plus the evidence behind it, built from the month view (vat_refund.py).

  VAT 200       page 1: boxes 01–18, "NIL" where a box is empty, as the form asks
  GDT pre-review  for GDT's officer: every claimed invoice already matched (TIN, e-invoice,
                amounts, supplier's declaration, patent) and the CamDX requests behind it
  Box 20        goods or services purchased on which a credit is claimed (fixed assets marked)
  Box 21        exports at 0% (customs declarations aren't in the CamDX sandbox)
  Box 22        goods and services supplied locally at the standard rate
  Checks        every CamDX check behind every purchase line, with its source
  Held back     purchases not claimed this month, and why
  Checklist     documents GDT asks for that Komnottra can't fetch (bank account…)
  Cover letter  the refund request to sign, when the business may ask for one

Komnottra prepares the records; GDT decides what is refunded. Submission is simulated.
"""
import io
from datetime import date
from typing import Any, Dict, List

from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from app.core.sanitize import sanitize_excel_cell
from app.services.excel_export import format_receipt_date
from app.services.vat_refund import BOXES, GDT_CHECKS

BRAND = "7A222B"
HEAD = Font(bold=True, color="FFFFFF")
HEAD_FILL = PatternFill("solid", fgColor=BRAND)
BOX_FILL = PatternFill("solid", fgColor="EFE6DC")
GREY = PatternFill("solid", fgColor="D9D9D9")
TITLE = Font(bold=True, size=14)
BOLD = Font(bold=True)
SMALL = Font(size=9, italic=True, color="666666")
THIN = Side(style="thin", color="999999")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
RIEL = '#,##0" ៛"'
LEVEL = {"ok": "✅ OK", "warn": "⚠️ Fix", "fail": "❌ Not creditable", "info": "ℹ️"}
STATUS = {"ok": "✅ Claimable", "fix": "⚠️ Fix needed", "no": "❌ Not creditable"}


def _t(value: Any) -> Any:
    return sanitize_excel_cell(value) if isinstance(value, str) else value


def _table(ws, row: int, headers: List[str], rows: List[List[Any]], money_cols=()) -> int:
    for c, h in enumerate(headers, 1):
        cell = ws.cell(row=row, column=c, value=h)
        cell.font, cell.fill, cell.border = HEAD, HEAD_FILL, BORDER
        cell.alignment = Alignment(wrap_text=True, vertical="top")
    for values in rows:
        row += 1
        for c, v in enumerate(values, 1):
            cell = ws.cell(row=row, column=c, value=_t(v))
            cell.alignment = Alignment(wrap_text=True, vertical="top")
            cell.border = BORDER
            if c in money_cols:
                cell.number_format = RIEL
    return row


def _total(ws, row: int, label_col: int, sums: Dict[int, float]) -> None:
    ws.cell(row=row, column=label_col, value="Total").font = BOLD
    for col, value in sums.items():
        cell = ws.cell(row=row, column=col, value=value)
        cell.font, cell.number_format, cell.border = BOLD, RIEL, BORDER


def _widths(ws, widths: List[int]) -> None:
    for i, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(i)].width = w


def _month_range(period: str) -> str:
    y, m = int(period[:4]), int(period[5:7])
    nxt = date(y + (m == 12), m % 12 + 1, 1)
    last = (nxt - date.resolution).day
    return f"From 01/{m:02d}/{y} to {last:02d}/{m:02d}/{y}"


def _dmy(iso: Any) -> str:
    if not iso:
        return "–"
    y, m, d = str(iso)[:10].split("-")
    return f"{d}/{m}/{y}"


CHECK_NAMES = {"tin": "TIN active", "invoice": "e-invoice verified", "amounts": "Amounts match",
               "declared": "Supplier declared it", "patent": "Supplier patent valid"}


def _pre_review(wb: Workbook, view: Dict[str, Any]) -> None:
    pr = view.get("preReview") or {}
    ws = wb.create_sheet("GDT pre-review", 1)
    ws["A1"], ws["A1"].font = "Pre-review for GDT: what's already checked", TITLE
    ws["A2"], ws["A2"].font = ("Each claimed invoice was matched through CamDX against GDT's own records before "
                               "filing. Re-run any check with the request IDs below."), SMALL
    held = pr.get("heldBack") or {}
    facts = [
        ("Invoices claimed (Box 20)", pr.get("claimed", 0)),
        ("VAT claimed", pr.get("claimedVat", 0)),
        ("Matched on all five GDT checks", f"{pr.get('matched', 0)} of {pr.get('claimed', 0)}"),
        ("Left for manual review", pr.get("manual", 0)),
        ("Checks run this month", pr.get("checksRun", 0)),
        ("Stopped before filing", f"{held.get('count', 0)} purchase(s), {round(held.get('vat', 0)):,} riel VAT "
                                  f"({held.get('toFix', 0)} to fix, {held.get('notCreditable', 0)} not creditable)"),
    ]
    r = 3
    for k, v in facts:
        r += 1
        ws.cell(row=r, column=1, value=k).font = BOLD
        cell = ws.cell(row=r, column=2, value=_t(v))
        if k == "VAT claimed":
            cell.number_format = RIEL
    rows = [[i["ref"], i["supplier"], i["tin"], i["gdtRef"] or "", i["net"], i["vat"],
             *[("✅ " + i["evidence"][c]) if c in i["evidence"] else "–" for c in GDT_CHECKS]]
            for i in pr.get("items") or []]
    end = _table(ws, r + 2, ["Invoice no.", "Supplier", "TIN", "GDT e-invoice", "Value excl. VAT", "VAT",
                             *[CHECK_NAMES[c] for c in GDT_CHECKS]], rows, money_cols=(5, 6))
    r = end + 2
    ws.cell(row=r, column=1, value="CamDX requests behind these checks").font = BOLD
    end = _table(ws, r + 1, ["Source", "Request ID", "Result"],
                 [[x["service"], x["requestId"] or "", x["summary"]] for x in pr.get("sources") or []])
    r = end + 2
    ws.cell(row=r, column=1, value="Left for GDT").font = BOLD
    for item in pr.get("leftForGdt") or []:
        r += 1
        ws.cell(row=r, column=1, value=_t("• " + item))
    _widths(ws, [30, 34, 14, 16, 16, 14, 30, 30, 34, 34, 34])


def _form_page(wb: Workbook, view: Dict[str, Any], b: Dict[str, float], filed, today: date) -> None:
    ws = wb.active
    ws.title = "VAT 200"
    company, ent, period = view["company"], view.get("enterprise") or {}, view["period"]
    ws["A1"], ws["A1"].font = "Return for Value Added Tax (Form VAT 200)", TITLE
    ws["A2"], ws["A2"].font = "General Department of Taxation, Ministry of Economy and Finance", SMALL
    ws["A3"], ws["A3"].font = "Prepared by Komnottra from CamDX records. Submission is simulated.", SMALL

    head = [
        ("01", "TIN", company.get("tin")),
        ("02", "Period covered by this return", _month_range(period)),
        ("03", "Name of Enterprise", ent.get("name") or company.get("name")),
        ("", "Business Activities", ent.get("activity")),
        ("", "Address", ent.get("address")),
        ("", "Phone", ent.get("phone")),
        ("", "E-mail", ent.get("email")),
    ]
    nil = not view["lines"] and not view["sales"]["invoices"]
    head.append(("04", "No purchases and no sales this month", "NIL" if nil else ""))
    r = 4
    for box, label, value in head:
        r += 1
        cell = ws.cell(row=r, column=1, value=box)
        if box:
            cell.fill, cell.font = BOX_FILL, BOLD
        ws.cell(row=r, column=2, value=label).font = BOLD
        ws.cell(row=r, column=3, value=_t(value or ""))

    def section(row: int, title: str) -> int:
        ws.cell(row=row, column=1, value=title).font = Font(bold=True, color=BRAND)
        ws.cell(row=row, column=3, value="Value exclusive of VAT").font = SMALL
        ws.cell(row=row, column=5, value="VAT").font = SMALL
        return row

    def box_row(row: int, label: str, left: str = None, right: str = None) -> None:
        ws.cell(row=row, column=2, value=label)
        for col, key in ((3, left), (5, right)):
            if key is None:
                if col == 5 and left is not None:
                    ws.cell(row=row, column=5).fill = GREY
                continue
            tag = ws.cell(row=row, column=col - 1 if col == 5 else 1, value=key)
            tag.fill, tag.font = BOX_FILL, BOLD
            amount = b.get(key) or 0
            cell = ws.cell(row=row, column=col, value=amount if amount else "NIL")
            cell.border = BORDER
            if amount:
                cell.number_format = RIEL

    r += 2
    box_row(r, BOXES["05"], right="05")
    r += 2
    section(r, "Month's purchases of goods and services (Input)")
    box_row(r + 1, BOXES["06"], left="06")
    box_row(r + 2, "Standard rated local purchases 10%", left="07", right="08")
    box_row(r + 3, "Standard rated imports 10%", left="09", right="10")
    box_row(r + 4, BOXES["11"], right="11")
    r += 6
    section(r, "Month's sales of goods and services or exports (Output)")
    box_row(r + 1, BOXES["12"], left="12")
    box_row(r + 2, BOXES["13"], left="13")
    box_row(r + 3, "Standard rated sales 10%", left="14", right="15")
    box_row(r + 4, BOXES["16"], right="16")
    r += 6
    ws.cell(row=r, column=2, value="If box 11 exceeds box 15, claim the difference for:").font = BOLD
    box_row(r + 1, "Refund", right="17")
    box_row(r + 2, "Credit carried forward", right="18")
    r += 4

    ws.cell(row=r, column=1, value="For Tax Official (simulated)").font = Font(bold=True, color=BRAND)
    official = [
        ("Choice", {"REFUND": "Refund (box 17)", "CARRY_FORWARD": "Credit carried forward (box 18)"}.get(
            (filed or {}).get("choice"), "Not filed yet")),
        ("Reference No.", (filed or {}).get("reference") or "–"),
        ("Decision expected by", (filed or {}).get("decisionDue") or "–"),
        ("Return due by", f"{_dmy(view.get('dueDate'))} on E-Filing; {_dmy(view.get('paperDueDate'))} on paper"),
        ("Refund", (view.get("refund") or {}).get("reason") or "–"),
        ("Prepared on", today.isoformat()),
    ]
    for k, v in official:
        r += 1
        ws.cell(row=r, column=2, value=k).font = BOLD
        ws.cell(row=r, column=3, value=_t(v))
    r += 2
    ws.cell(row=r, column=1, value=(
        "We have examined all items on this return and the annexes attached here with. We have clear, correct, "
        "and full supporting documents to ensure that all information on this return is true and accurate.")).font = SMALL
    ws.cell(row=r + 2, column=2, value="Director/Manager/Owner of Enterprise (Signature & Seal): ____________________")
    ws.cell(row=r + 3, column=1, value=(
        "Komnottra prepares records; GDT decides eligibility and approval. Not an official GDT form.")).font = SMALL
    _widths(ws, [8, 52, 22, 6, 18])


def build_pack(view: Dict[str, Any], workspace_name: str, today: date) -> io.BytesIO:
    company, period, filed = view["company"], view["period"], view.get("filed")
    b = filed["boxes"] if filed else view["boxes"]
    claimed = [l for l in view["lines"] if l["counts"]]
    refund = view.get("refund") or {}
    held = [l for l in view["lines"] if not l["counts"]]
    sales = view["sales"]["documents"]
    wb = Workbook()
    _form_page(wb, view, b, filed, today)
    _pre_review(wb, view)

    # Box 20
    ws = wb.create_sheet("Box 20")
    ws["A1"], ws["A1"].font = "20  Goods or services imported or purchased on which a credit is claimed", TITLE
    ws["A2"], ws["A2"].font = "Fixed assets are marked (the form asks to circle their serial No.).", SMALL
    rows = [[f"({i})" if l["fixedAsset"] else i, l["description"], l["qty"], format_receipt_date(l["date"]), l["ref"],
             f'{l["supplier"]["officialName"] or l["supplier"]["name"]} ({l["supplier"]["tin"]})', l["net"],
             l["vat"], "Yes" if l["fixedAsset"] else "", l["gdtRef"] or "", l["photos"]]
            for i, l in enumerate(claimed, 1)]
    end = _table(ws, 4, ["No.", "Description of goods or services", "Quantity", "Date of purchase",
                         "Invoice / Customs declaration no.", "Supplier", "Value exclusive of VAT", "VAT",
                         "Fixed asset", "GDT e-invoice", "Receipt photos"], rows, money_cols=(7, 8))
    _total(ws, end + 1, 6, {7: sum(l["net"] for l in claimed), 8: sum(l["vat"] for l in claimed)})
    _widths(ws, [6, 34, 10, 14, 18, 40, 18, 14, 10, 14, 10])

    # Box 21
    ws = wb.create_sheet("Box 21")
    ws["A1"], ws["A1"].font = "21  Goods or services exported on which zero rate is claimed", TITLE
    ws["A2"], ws["A2"].font = ("Exports need customs declarations (GDCE), which aren't in the CamDX sandbox. "
                               "Sales without VAT to buyers in Cambodia are in box 12, not here."), SMALL
    end = _table(ws, 4, ["No.", "Description of goods or services", "Quantity", "Date of export",
                         "Customs declaration number", "Exit point", "Export value"], [], money_cols=(7,))
    _total(ws, end + 1, 2, {7: 0})
    _widths(ws, [6, 36, 10, 14, 24, 14, 16])

    # Box 22
    ws = wb.create_sheet("Box 22")
    ws["A1"], ws["A1"].font = "22  Goods or services locally supplied at standard rate", TITLE
    ws["A2"], ws["A2"].font = "From your SALE return to GDT (tax submissions) and the e-invoices in it.", SMALL
    taxed = [d for d in sales if not d.get("zeroRated")]
    rows = [[i, l["description"], l["qty"], l["net"], d["ref"]]
            for i, (d, l) in enumerate(((d, l) for d in taxed for l in (d["lines"] or [
                {"description": d["ref"], "qty": "", "net": d["net"]}])), 1)]
    end = _table(ws, 4, ["No.", "Description of goods", "Quantity", "Value exclusive of VAT", "Invoice no."],
                 rows, money_cols=(4,))
    _total(ws, end + 1, 2, {4: sum(d["net"] for d in taxed)})
    _widths(ws, [6, 40, 10, 20, 16])

    # Checks
    ws = wb.create_sheet("Checks")
    ws["A1"], ws["A1"].font = "CamDX checks behind every purchase line", TITLE
    rows = [[l["ref"], l["supplier"]["name"], STATUS[l["status"]], c["label"], LEVEL.get(c["level"], c["level"]),
             c["message"], c["source"]] for l in view["lines"] for c in l["checks"]]
    _table(ws, 3, ["Invoice no.", "Supplier", "Line", "Check", "Result", "Detail", "Source"], rows)
    _widths(ws, [16, 30, 18, 26, 16, 70, 12])

    # Held back
    ws = wb.create_sheet("Held back")
    ws["A1"], ws["A1"].font = "Purchases not claimed this month", TITLE
    rows = [[l["ref"], l["supplier"]["name"], l["vat"],
             STATUS[l["status"]] if l["status"] != "ok" else "Waiting for approval",
             next((c["message"] for c in l["checks"] if c["level"] in ("fail", "warn")), "Approve it to claim it.")]
            for l in held]
    _table(ws, 3, ["Invoice no.", "Supplier", "VAT", "Status", "Why"], rows, money_cols=(3,))
    _widths(ws, [16, 30, 14, 22, 80])

    # Checklist
    ws = wb.create_sheet("Checklist")
    ws["A1"], ws["A1"].font = "Documents to attach", TITLE
    rows = [
        ["Tax invoices for every Box 20 line", "✅" if claimed else "–", "Receipt photos in Komnottra, e-invoices at GDT"],
        ["Company details up to date with MOC", "✅" if company.get("businessStatus") == "ACTIVE" else "Check",
         f"Registered as {company.get('name')} ({company.get('businessStatus')})"],
        ["Bank account in riel in the company's name", "Check", "Confirm it with GDT: Komnottra can't see it"],
        ["Customs declarations (Box 21 exports, imports)", "–",
         "Only if you export or import: not in the CamDX sandbox, attach copies"],
        ["Purchase and sales journals for the credit months", "✅", "Box 20 and Box 22 sheets; full books in Komnottra"],
        ["VAT returns for every month of the credit", "Check",
         f"Credit since {refund.get('creditSince') or period}: attach those months' returns"],
        ["Contracts for large purchases", "Check", "Attach if GDT asks"],
        ["Signed and stamped return and refund request", "Check" if refund.get("eligible") else "–",
         "VAT 200 sheet and Cover letter sheet" if refund.get("eligible") else "No refund request this month"],
    ]
    _table(ws, 3, ["Document", "Status", "Note"], rows)
    _widths(ws, [46, 10, 70])

    # Cover letter: only a refund request when the business may ask for one
    ws = wb.create_sheet("Cover letter")
    amount = b.get("17") or (view["summary"]["credit"] if refund.get("eligible") else 0)
    basis = {"EXPORTER": "as an exporter", "QIP": "as a qualified investment project"}.get(refund.get("basis"),
             f"having carried an input tax credit for {refund.get('creditMonths')} consecutive months")
    if not refund.get("eligible"):
        letter = [
            "No refund request this month.",
            "",
            refund.get("reason") or "",
            "",
            f"File the {period} return with the credit carried forward (box 18): "
            f"{round(b.get('18') or 0):,} riel.",
        ]
    else:
        letter = [
            "To: The Director General, General Department of Taxation",
            f"Subject: Request for VAT refund, period {period}",
            "",
            f"{company.get('name') or workspace_name} (TIN {company.get('tin')}), {basis}, requests the refund of "
            f"{round(amount):,} riel of input tax credit for {period}, as declared in box 17 of Form VAT 200, "
            "under Prakas 576 MEF.Prk (19 June 2018) and Instruction 018 (8 August 2023).",
            f"The {len(claimed)} purchase invoice(s) claimed are listed in Box 20. Each has been matched to GDT's "
            "e-invoice records and the supplier's own sales declaration: see the GDT pre-review sheet.",
            "Please pay the refund into the company's riel bank account registered with GDT.",
            "Supporting documents are attached as listed in the checklist.",
            "",
            "Signed: ______________________   Name: ______________________   Date: ____________   (company seal)",
        ]
    for i, line in enumerate(letter, 1):
        ws.cell(row=i, column=1, value=_t(line)).alignment = Alignment(wrap_text=True)
    _widths(ws, [110])

    out = io.BytesIO()
    wb.save(out)
    out.seek(0)
    return out
