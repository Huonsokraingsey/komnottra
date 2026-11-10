import os
import io
import json
import re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from typing import List, Dict, Any, Optional
from app.config import settings
from app.models.entities import Receipt
from app.core.sanitize import sanitize_excel_cell
from datetime import date, datetime

_DATE_FORMATS = ("%Y-%m-%d", "%d/%m/%Y", "%d-%m-%Y", "%Y/%m/%d")


def parse_receipt_date(value: Any) -> Optional[date]:
    """Receipts store dates as text in a few formats (2026-11-10 or 10/11/2026)."""
    text = str(value or "").strip()[:10]
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    return None


def format_receipt_date(value: Any) -> str:
    """Shows every date the same way in reports: DD/MM/YYYY."""
    d = parse_receipt_date(value)
    return d.strftime("%d/%m/%Y") if d else (str(value).strip() if value else "—")


def _receipt_date_key(item: Any) -> date:
    raw = item.get("date") if isinstance(item, dict) else getattr(item, "date", None)
    return parse_receipt_date(raw) or date.max


def extract_items_from_receipt(r: Any) -> List[Dict[str, Any]]:
    """Extracts line items list from dict or Receipt model, falling back to parsing description string if needed."""
    raw_items = []
    if isinstance(r, dict):
        raw_items = r.get("items") or []
        if not raw_items and r.get("rawExtractedJson"):
            try:
                parsed = json.loads(r["rawExtractedJson"])
                if isinstance(parsed, str):
                    parsed = json.loads(parsed)
                if isinstance(parsed, dict):
                    raw_items = parsed.get("items") or []
                elif isinstance(parsed, list):
                    raw_items = parsed
            except Exception:
                pass
        if not raw_items and r.get("raw_extracted_json"):
            try:
                parsed = json.loads(r["raw_extracted_json"])
                if isinstance(parsed, str):
                    parsed = json.loads(parsed)
                if isinstance(parsed, dict):
                    raw_items = parsed.get("items") or []
                elif isinstance(parsed, list):
                    raw_items = parsed
            except Exception:
                pass
    else:
        if hasattr(r, "items") and getattr(r, "items", None):
            raw_items = getattr(r, "items")
        elif hasattr(r, "raw_extracted_json") and r.raw_extracted_json:
            try:
                parsed = json.loads(r.raw_extracted_json)
                if isinstance(parsed, str):
                    parsed = json.loads(parsed)
                if isinstance(parsed, dict):
                    raw_items = parsed.get("items") or []
                elif isinstance(parsed, list):
                    raw_items = parsed
            except Exception:
                pass

    valid_items = []
    if isinstance(raw_items, list):
        for it in raw_items:
            if isinstance(it, dict):
                name = str(it.get("name") or it.get("description") or "").strip()
                if not name:
                    continue
                try:
                    qty = float(it.get("qty", 1) or 1)
                    qty_clean = int(qty) if qty.is_integer() else qty
                except Exception:
                    qty_clean = 1
                try:
                    total = float(it.get("total", 0.0) or 0.0) if it.get("total") is not None else None
                except Exception:
                    total = None
                try:
                    unit_price = float(it.get("unitPrice") or it.get("unit_price") or 0.0) if (it.get("unitPrice") is not None or it.get("unit_price") is not None) else None
                except Exception:
                    unit_price = None

                if (total is None or total <= 0) and unit_price is not None and unit_price > 0:
                    total = unit_price * (qty if isinstance(qty, (int, float)) else 1)
                elif total is not None and total > 0 and (unit_price is None or unit_price <= 0) and qty > 0:
                    unit_price = round(total / qty, 2)

                valid_items.append({
                    "name": name,
                    "qty": qty_clean,
                    "unitPrice": unit_price,
                    "total": total,
                })

    # If no items found or items lack positive amounts, attempt sidecar JSON lookup on disk
    has_positive_amounts = any((it.get("total") is not None and float(it.get("total") or 0.0) > 0) for it in valid_items)
    if not valid_items or not has_positive_amounts:
        cached_data = None
        img_url = ""
        if isinstance(r, dict):
            img_url = r.get("imageUrl") or r.get("image_url") or ""
        else:
            img_url = getattr(r, "imageUrl", "") or getattr(r, "image_url", "") or ""

        if img_url:
            base_name = os.path.basename(str(img_url).split("?")[0])
            name_no_ext = os.path.splitext(base_name)[0]
            json_path = os.path.join(settings.UPLOAD_DIR, name_no_ext + ".json")
            if os.path.exists(json_path):
                try:
                    with open(json_path, "r", encoding="utf-8") as jf:
                        cached_data = json.load(jf)
                except Exception:
                    pass

        if not cached_data:
            r_no = ""
            if isinstance(r, dict):
                r_no = str(r.get("receiptNo") or r.get("receipt_no") or r.get("no") or "").strip()
            else:
                r_no = str(getattr(r, "receiptNo", "") or getattr(r, "receipt_no", "") or getattr(r, "no", "") or "").strip()

            if r_no and r_no not in ("—", "-", "") and os.path.exists(settings.UPLOAD_DIR):
                for fname in os.listdir(settings.UPLOAD_DIR):
                    if fname.endswith(".json"):
                        try:
                            fpath = os.path.join(settings.UPLOAD_DIR, fname)
                            with open(fpath, "r", encoding="utf-8") as jf:
                                cand = json.load(jf)
                            cand_no = str(cand.get("receiptNo") or "").strip()
                            if cand_no and cand_no.lower() == r_no.lower():
                                cached_data = cand
                                break
                        except Exception:
                            pass

        if cached_data and cached_data.get("items"):
            sidecar_items = []
            for it in cached_data.get("items", []):
                if isinstance(it, dict):
                    name = str(it.get("name") or it.get("description") or "").strip()
                    if not name:
                        continue
                    try:
                        qty = float(it.get("qty", 1) or 1)
                        qty_clean = int(qty) if qty.is_integer() else qty
                    except Exception:
                        qty_clean = 1
                    try:
                        total = float(it.get("total", 0.0) or 0.0) if it.get("total") is not None else None
                    except Exception:
                        total = None
                    try:
                        unit_price = float(it.get("unitPrice") or it.get("unit_price") or 0.0) if (it.get("unitPrice") is not None or it.get("unit_price") is not None) else None
                    except Exception:
                        unit_price = None

                    if (total is None or total <= 0) and unit_price is not None and unit_price > 0:
                        total = round(unit_price * qty_clean, 2)
                    elif total is not None and total > 0 and (unit_price is None or unit_price <= 0) and qty_clean > 0:
                        unit_price = round(total / qty_clean, 2)

                    sidecar_items.append({
                        "name": name,
                        "qty": qty_clean,
                        "unitPrice": unit_price,
                        "total": total,
                    })
            if sidecar_items:
                valid_items = sidecar_items

    # If no explicit items array found, attempt to parse description if formatted with items/quantities (e.g. 'ICE-LATTE (x5 - $10.00), CAKE (x2 - $10.00)')
    if not valid_items:
        desc = ""
        if isinstance(r, dict):
            desc = str(r.get("description") or r.get("note") or "").strip()
        else:
            desc = str(getattr(r, "description", "") or getattr(r, "note", "") or "").strip()

        if desc and ("," in desc or "\n" in desc or re.search(r"\(x\d+\)", desc, re.I)):
            chunks = [c.strip() for c in desc.replace("\n", ",").split(",") if c.strip()]
            parsed_chunks = []
            for c in chunks:
                tot_val = None
                up_val = None

                # Check price match in chunk
                p_match = re.search(r"[\$៛]\s*(\d+(?:\.\d+)?)|(\d+(?:\.\d+)?)\s*[\$៛]", c)
                if p_match:
                    try:
                        tot_val = float(p_match.group(1) or p_match.group(2))
                    except Exception:
                        tot_val = None

                m = re.match(r"^(.*?)\s*\(\s*x?\s*(\d+(?:\.\d+)?)(?:\s*[-@:]\s*[\$៛]?\s*(\d+(?:\.\d+)?))?\s*\)$", c, re.I)
                if m:
                    name, q = m.group(1).strip(), float(m.group(2))
                    if m.group(3):
                        try:
                            tot_val = float(m.group(3))
                        except Exception:
                            pass
                    if tot_val is not None and q > 0:
                        up_val = round(tot_val / q, 2)
                    clean_name = re.sub(r"[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]", "", name).strip(" -:@")
                    parsed_chunks.append({"name": clean_name or name, "qty": int(q) if q.is_integer() else q, "unitPrice": up_val, "total": tot_val})
                    continue

                m2 = re.match(r"^(\d+(?:\.\d+)?)\s*x\s*(.*)$", c, re.I)
                if m2:
                    q, name = float(m2.group(1)), m2.group(2).strip()
                    if tot_val is not None and q > 0:
                        up_val = round(tot_val / q, 2)
                    clean_name = re.sub(r"[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]", "", name).strip(" -:@")
                    parsed_chunks.append({"name": clean_name or name, "qty": int(q) if q.is_integer() else q, "unitPrice": up_val, "total": tot_val})
                    continue

                m3 = re.match(r"^(.*?)\s+x\s*(\d+(?:\.\d+)?)$", c, re.I)
                if m3:
                    name, q = m3.group(1).strip(), float(m3.group(2))
                    if tot_val is not None and q > 0:
                        up_val = round(tot_val / q, 2)
                    clean_name = re.sub(r"[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]", "", name).strip(" -:@")
                    parsed_chunks.append({"name": clean_name or name, "qty": int(q) if q.is_integer() else q, "unitPrice": up_val, "total": tot_val})
                    continue

                if len(chunks) > 1:
                    clean_name = re.sub(r"[\$៛]\s*\d+(?:\.\d+)?|\d+(?:\.\d+)?\s*[\$៛]", "", c).strip(" -:@")
                    parsed_chunks.append({"name": clean_name or c, "qty": 1, "unitPrice": tot_val, "total": tot_val})

            if len(parsed_chunks) > 1:
                valid_items = parsed_chunks

    return valid_items


def _ledger_field(r: Any, attr: str, key: str, default: Any = None) -> Any:
    """Reads a value from an ORM receipt or from a camelCase dict."""
    value = r.get(key) if isinstance(r, dict) else getattr(r, attr, None)
    return default if value in (None, "") else value


def _person_name(person: Any) -> Optional[str]:
    if isinstance(person, dict):
        return person.get("name") or person.get("email")
    if person is not None:
        return getattr(person, "name", None) or getattr(person, "email", None)
    return None


def generate_expense_ledger_excel(
    receipts: List[Receipt], base_currency: str = "KHR", exchange_rate: float = 4100.0
) -> io.BytesIO:
    """
    General ledger: every receipt (income and expense) with a Type column, plus
    Total income, Total expenses and Net in the workspace's main currency.
    Cells are sanitized against formula injection (CWE-1236).
    """
    base = "USD" if (base_currency or "").upper() == "USD" else "KHR"
    base_fmt = "$#,##0.00" if base == "USD" else '#,##0 "៛"'

    wb = Workbook()
    ws = wb.active
    ws.title = "Ledger"
    ws.views.sheetView[0].showGridLines = True

    headers = [
        ("No.", 7),
        ("Date", 13),
        ("Type", 11),
        ("Receipt no.", 15),
        ("Payee / Client", 26),
        ("Vendor TIN", 17),
        ("Description", 28),
        ("Claimant", 18),
        ("Department", 17),
        ("Project / budget line", 22),
        ("Expense code", 16),
        ("Payment method", 15),
        ("Currency", 10),
        ("Rate", 9),
        ("Amount excl. VAT", 17),
        ("VAT", 13),
        ("Total", 15),
        (f"Total ({base})", 18),
        ("Status", 13),
        ("Approved by", 18),
    ]
    col = {name: i for i, (name, _) in enumerate(headers, start=1)}
    type_col = get_column_letter(col["Type"])
    base_col_idx = col[f"Total ({base})"]
    base_col = get_column_letter(base_col_idx)
    numeric_cols = {col["Rate"], col["Amount excl. VAT"], col["VAT"], col["Total"], base_col_idx}

    for idx, (_, width) in enumerate(headers, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width

    # Header row
    burgundy_fill = PatternFill(start_color="7A222B", end_color="7A222B", fill_type="solid")
    header_font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
    thin = Side(style="thin", color="5A1820")
    header_border = Border(top=thin, left=thin, right=thin, bottom=Side(style="medium", color="5A1820"))
    ws.row_dimensions[1].height = 26
    for idx, (name, _) in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=idx, value=name)
        cell.fill = burgundy_fill
        cell.font = header_font
        cell.border = header_border
        cell.alignment = Alignment(vertical="center", horizontal="right" if idx in numeric_cols else "left")
    ws.freeze_panes = "A2"

    zebra_fill = PatternFill(start_color="FDFBF8", end_color="FDFBF8", fill_type="solid")
    data_side = Side(style="thin", color="EFE8DE")
    data_border = Border(bottom=data_side, right=data_side)
    income_font = Font(name="Segoe UI", size=9.5, bold=True, color="0F766E")
    expense_font = Font(name="Segoe UI", size=9.5, bold=True, color="991B1B")

    current_row = 2
    for idx, r in enumerate(receipts):
        is_income = str(_ledger_field(r, "type", "type", "EXPENSE")).upper() == "INCOME"
        currency_val = str(_ledger_field(r, "currency", "currency", "KHR")).upper()
        stored_rate = float(_ledger_field(r, "rate", "rate", 0.0) or 0.0)
        # Riel receipts are saved with rate 1, so fall back to the workspace rate.
        rate_val = stored_rate if stored_rate > 1 else float(exchange_rate or 4100.0)
        total_val = float(_ledger_field(r, "total", "total", 0.0))
        vat_val = float(_ledger_field(r, "vat", "vat", 0.0))
        excl_val = float(_ledger_field(r, "amount_excl_vat", "amountExclVat", max(0.0, total_val - vat_val)))
        status_val = str(_ledger_field(r, "status", "status", "APPROVED"))

        # Convert with the receipt's own rate so totals stay right even if the main currency changes later.
        if currency_val == base:
            base_val = total_val
        elif base == "USD":
            base_val = round(total_val / rate_val, 2) if rate_val else 0.0
        else:
            base_val = round(total_val * rate_val)

        claimant = r.get("claimant") if isinstance(r, dict) else getattr(r, "claimant", None)
        approver = (r.get("approvedBy") or r.get("approved_by")) if isinstance(r, dict) else getattr(r, "approved_by", None)

        row_values = [
            idx + 1,
            format_receipt_date(_ledger_field(r, "date", "date")),
            "Income" if is_income else "Expense",
            sanitize_excel_cell(str(_ledger_field(r, "receipt_no", "receiptNo", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "payee", "payee", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "vendor_tin", "vendorTin", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "description", "description", "—"))),
            sanitize_excel_cell(_person_name(claimant) or "—"),
            sanitize_excel_cell(str(_ledger_field(r, "department", "department", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "project", "project", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "expense_code", "expenseCode", "—"))),
            sanitize_excel_cell(str(_ledger_field(r, "payment_method", "paymentMethod", "—"))),
            currency_val,
            rate_val,
            excl_val,
            vat_val,
            total_val,
            base_val,
            status_val,
            sanitize_excel_cell(_person_name(approver) or "—"),
        ]

        money_fmt = "$#,##0.00" if currency_val == "USD" else "#,##0"
        for c_idx, val in enumerate(row_values, start=1):
            cell = ws.cell(row=current_row, column=c_idx, value=val)
            cell.font = Font(name="Segoe UI", size=9.5)
            cell.border = data_border
            cell.alignment = Alignment(vertical="center", horizontal="right" if c_idx in numeric_cols else "left")
            if idx % 2 == 0:
                cell.fill = zebra_fill

            if c_idx == col["Type"]:
                cell.font = income_font if is_income else expense_font
            elif c_idx == col["Rate"]:
                cell.number_format = "#,##0"
            elif c_idx in (col["Amount excl. VAT"], col["VAT"]):
                cell.number_format = money_fmt
            elif c_idx == col["Total"]:
                cell.number_format = money_fmt
                cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="1A73E8")
            elif c_idx == base_col_idx:
                cell.number_format = base_fmt
                cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="0F766E" if is_income else "1F1916")
            elif c_idx == col["Status"]:
                color = {"APPROVED": "137333", "REIMBURSED": "1A73E8"}.get(status_val, "D97706")
                cell.font = Font(name="Segoe UI", size=9.5, bold=True, color=color)

        current_row += 1

    # Summary: Total income, Total expenses, Net (live Excel formulas)
    last = current_row - 1
    summary_fill = PatternFill(start_color="F5EFE6", end_color="F5EFE6", fill_type="solid")
    if last >= 2:
        type_range = f"{type_col}2:{type_col}{last}"
        value_range = f"{base_col}2:{base_col}{last}"
        rows = [
            (f"Total income ({base})", f'=SUMIF({type_range},"Income",{value_range})', "0F766E"),
            (f"Total expenses ({base})", f'=SUMIF({type_range},"Expense",{value_range})', "991B1B"),
            (f"Net (income − expenses, {base})", f"={base_col}{current_row + 1}-{base_col}{current_row + 2}", "1F1916"),
        ]
        current_row += 1  # blank spacer row
        for label, formula, color in rows:
            ws.row_dimensions[current_row].height = 24
            ws.merge_cells(start_row=current_row, start_column=1, end_row=current_row, end_column=base_col_idx - 1)
            label_cell = ws.cell(row=current_row, column=1, value=label)
            label_cell.font = Font(name="Segoe UI", size=10, bold=True, color="1F1916")
            label_cell.alignment = Alignment(vertical="center", horizontal="right", indent=1)
            for c_idx in range(1, len(headers) + 1):
                ws.cell(row=current_row, column=c_idx).fill = summary_fill
            total_cell = ws.cell(row=current_row, column=base_col_idx, value=formula)
            total_cell.font = Font(name="Segoe UI", size=11, bold=True, color=color)
            total_cell.number_format = base_fmt
            total_cell.alignment = Alignment(vertical="center", horizontal="right")
            current_row += 1
    else:
        ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=len(headers))
        empty = ws.cell(row=2, column=1, value="No receipts for this period.")
        empty.font = Font(name="Segoe UI", size=10, italic=True, color="8C8075")
        empty.alignment = Alignment(vertical="center", horizontal="center")

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output


def generate_gdt_sales_record_excel(
    receipts: list,
    company_name: str = "",
    company_name_km: str = "",
    tin: str = "",
    address: str = "",
    month_year: str = "",
    exchange_rate: float = 4100.0,
) -> io.BytesIO:
    """
    Generates the official Cambodian GDT Monthly Sales Record (សៀវភៅកត់ត្រាការលក់)
    in full A4 Landscape orientation, exactly replicating the standard GDT tax format:
    - 13 standard columns: S1 to S13
    - S1-S6: Invoice Details (Date, Inv #, Client, Client TIN, Description, Qty)
    - S7-S8: VAT Exemption & Export Sales
    - S9-S10: Local Sales to VAT-Registered Companies (Taxable Base & 10% Output VAT)
    - S11-S12: Local Sales to Consumers/Non-registered (Taxable Base & 10% Output VAT)
    - S13: Total Inclusive
    - Official Yellow Summary Totals in USD and KHR (using live NBC exchange rate)
    - Page setup: A4 Landscape, fit-to-width for 1-page wide printing
    """
    wb = Workbook()
    ws = wb.active
    ws.title = "Sale Record"
    ws.views.sheetView[0].showGridLines = True

    # Page setup: Standard A4 Landscape
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    # Fonts - Official Cambodian GDT Tax Standard
    FONT_MUOL = "Khmer OS Muol Light"
    FONT_SIEMREAP = "Khmer OS Siemreap"

    title_muol_font = Font(name=FONT_MUOL, size=11, bold=True, color="1F1916")
    co_title_font = Font(name=FONT_SIEMREAP, size=12, bold=True, color="1F1916")
    period_font = Font(name=FONT_SIEMREAP, size=10, bold=True, color="4A3E39")
    label_bold_font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")
    label_font = Font(name=FONT_SIEMREAP, size=9, color="333333")
    header_font = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="000000")
    code_font = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="1F1916")
    code_font_red = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="C00000")
    data_font = Font(name=FONT_SIEMREAP, size=9, color="1F1916")
    total_font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")

    # Borders
    thin_side = Side(style="thin", color="000000")
    grid_border = Border(top=thin_side, left=thin_side, right=thin_side, bottom=thin_side)
    double_bottom_border = Border(top=thin_side, left=thin_side, right=thin_side, bottom=Side(style="double", color="000000"))

    # Fills
    header_fill = PatternFill(start_color="F9F7F5", end_color="F9F7F5", fill_type="solid")
    code_fill = PatternFill(start_color="F2EFE9", end_color="F2EFE9", fill_type="solid")
    yellow_fill = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")

    # Column Widths (Cols A to M -> S1 to S13)
    col_widths = {
        "A": 11,  # S1: Date
        "B": 13,  # S2: Rec/Inv
        "C": 22,  # S3: Clients
        "D": 18,  # S4: VAT no
        "E": 24,  # S5: Description
        "F": 7,   # S6: Qty
        "G": 14,  # S7: Sale (Exemption)
        "H": 14,  # S8: Export Sale
        "I": 15,  # S9: Local Sale VAT Co (Taxable)
        "J": 11,  # S10: VAT
        "K": 15,  # S11: Local Sale Consumer (Taxable)
        "L": 11,  # S12: VAT
        "M": 16,  # S13: Total (VAT inclusive)
    }
    for col_letter, width in col_widths.items():
        ws.column_dimensions[col_letter].width = width

    # Row 1-4: Header Block
    ws.row_dimensions[1].height = 24
    ws.merge_cells("A1:M1")
    ws["A1"] = sanitize_excel_cell(company_name_km or company_name or "")
    ws["A1"].font = title_muol_font
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[2].height = 24
    ws.merge_cells("A2:M2")
    ws["A2"] = sanitize_excel_cell(company_name if company_name_km else "")
    ws["A2"].font = co_title_font
    ws["A2"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[3].height = 26
    ws.merge_cells("A3:M3")
    ws["A3"] = "សៀវភៅកត់ត្រាការលក់ ( SALE RECORD )"
    ws["A3"].font = title_muol_font
    ws["A3"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[4].height = 20
    ws.merge_cells("A4:M4")
    ws["A4"] = sanitize_excel_cell(month_year or "")
    ws["A4"].font = period_font
    ws["A4"].alignment = Alignment(horizontal="center", vertical="center")

    # Row 6: Address & TIN
    ws.row_dimensions[6].height = 20
    ws["A6"] = "អាសយដ្ឋាន:"
    ws["A6"].font = label_bold_font
    ws["B6"] = sanitize_excel_cell(address or "")
    ws["B6"].font = label_font

    ws["I6"] = "លេខអត្តសញ្ញាណកម្មអាករលើតម្លៃបន្ថែម TIN"
    ws["I6"].font = label_bold_font
    ws["L6"] = sanitize_excel_cell(tin or "")
    ws["L6"].font = Font(name=FONT_SIEMREAP, size=9.5, bold=True, color="000000")

    # Row 7: Exchange Rate
    ws.row_dimensions[7].height = 20
    ws["I7"] = "Average Exchange Rate"
    ws["I7"].font = label_bold_font
    ws["L7"] = float(exchange_rate or 4100.0)
    ws["L7"].font = Font(name=FONT_SIEMREAP, size=9.5, bold=True, color="000000")
    ws["L7"].number_format = "#,##0"

    # Row 8: Table Main Group Headers
    ws.row_dimensions[8].height = 26
    ws.merge_cells("A8:F8")
    ws["A8"] = "វិក្កយបត្រ (Invoice / Receipt)"
    ws["A8"].font = header_font
    ws["A8"].alignment = Alignment(horizontal="center", vertical="center")
    ws["A8"].fill = header_fill

    ws.merge_cells("G8:L8")
    ws["G8"] = "ការលក់ (Sales)"
    ws["G8"].font = header_font
    ws["G8"].alignment = Alignment(horizontal="center", vertical="center")
    ws["G8"].fill = header_fill

    ws.merge_cells("M8:M9")
    ws["M8"] = "សរុបថ្លៃលក់រួមទាំង\nអាករ\nTotal (VAT inclusive)"
    ws["M8"].font = header_font
    ws["M8"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
    ws["M8"].fill = header_fill

    # Apply borders for merged groups
    for c in range(1, 14):
        ws.cell(row=8, column=c).border = grid_border

    # Row 9: Sub-Headers (48pt height to avoid clipping multi-line Khmer script)
    ws.row_dimensions[9].height = 48
    sub_headers = [
        (1, "ថ្ងៃខែ\nDate"),
        (2, "លេខវិក្កយបត្រ\nRec/Inv"),
        (3, "អ្នកទិញ\nClients"),
        (4, "លេខ អតប\nVAT no"),
        (5, "សេចក្តីបរិយាយ\nDescription"),
        (6, "បរិមាណ\nQty"),
        (7, "ការផ្គត់ផ្គង់មិនជាប់\nអាករ\nSale (VAT\nExemption)"),
        (8, "ការនាំចេញ\nExport Sale"),
        (9, "ការលក់អោយបុគ្គលជាប់អាករ\nតម្លៃជាប់អាករ\nLocal Sale (VAT\nRegistered Co)"),
        (10, "អាករ\nVAT"),
        (11, "ការលក់អោយអ្នកប្រើប្រាស់\nតម្លៃជាប់អាករ\nLocal Sale\n(Consumer)"),
        (12, "អាករ\nVAT"),
    ]
    for col_idx, text in sub_headers:
        cell = ws.cell(row=9, column=col_idx, value=text)
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.fill = header_fill
        cell.border = grid_border
    ws.cell(row=9, column=13).border = grid_border

    # Row 10: Column Reference Codes (S1 to S13)
    ws.row_dimensions[10].height = 20
    for idx in range(1, 14):
        code_str = f"S{idx}"
        cell = ws.cell(row=10, column=idx, value=code_str)
        cell.font = code_font_red if idx == 13 else code_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.fill = code_fill
        cell.border = grid_border

    # Filter only Income receipts
    income_receipts = []
    for r in receipts:
        if isinstance(r, dict):
            rtype = r.get("type") or "EXPENSE"
            if rtype == "INCOME":
                income_receipts.append(r)
        else:
            if (getattr(r, "type", None) or "EXPENSE") == "INCOME":
                income_receipts.append(r)

    # Sort chronologically by date
    income_receipts.sort(key=_receipt_date_key)

    # Populate Data Rows starting at Row 11
    current_row = 11
    if not income_receipts:
        # Provide 1 clean empty template row
        ws.row_dimensions[11].height = 24
        for c_idx in range(1, 14):
            c_cell = ws.cell(row=11, column=c_idx, value="-" if c_idx >= 7 else "")
            c_cell.font = data_font
            c_cell.border = grid_border
            c_cell.alignment = Alignment(horizontal="center", vertical="center")
        current_row = 12
    else:
        for r in income_receipts:
            if isinstance(r, dict):
                r_date = r.get("date", "—")
                r_no = r.get("receiptNo") or r.get("receipt_no") or "—"
                r_client = r.get("payee") or r.get("client") or "—"
                r_tin = r.get("vendorTin") or r.get("vendor_tin") or ""
                r_desc = r.get("description") or r.get("note") or "Sale of goods"
                raw_qty = r.get("qty", 1)
                raw_total = float(r.get("total", 0.0) or 0.0)
                raw_vat = float(r.get("vat", 0.0) or 0.0)
                curr = (r.get("currency") or "USD").upper()
                is_export = "export" in r_desc.lower() or "នាំចេញ" in r_desc
            else:
                r_date = r.date or "—"
                r_no = r.receipt_no or "—"
                r_client = r.payee or "—"
                r_tin = r.vendor_tin or ""
                r_desc = r.description or "Sale of goods"
                raw_qty = 1
                raw_total = float(r.total or 0.0)
                raw_vat = float(r.vat or 0.0)
                curr = (r.currency or "USD").upper()
                is_export = "export" in (r_desc or "").lower()

            # Convert to USD base if entered in KHR
            if curr == "KHR":
                total_usd = raw_total / exchange_rate
                vat_usd = raw_vat / exchange_rate if raw_vat > 0 else 0.0
            else:
                total_usd = raw_total
                vat_usd = raw_vat if raw_vat > 0 else 0.0

            taxable_usd = max(0.0, total_usd - vat_usd) if vat_usd > 0 else total_usd
            has_tin = bool(r_tin and r_tin not in ("—", "-", ""))

            # Extract any line items
            valid_items = extract_items_from_receipt(r)

            has_item_prices = False
            if len(valid_items) > 1:
                for it in valid_items:
                    it_tot = float(it.get("total") or 0.0)
                    it_up = float(it.get("unitPrice") or 0.0) if it.get("unitPrice") is not None else 0.0
                    it_q = float(it.get("qty", 1) or 1)
                    if it_tot <= 0 and it_up > 0:
                        it["total"] = round(it_up * it_q, 2)

                items_sum = sum(float(it.get("total") or 0.0) for it in valid_items)
                if items_sum > 0 and (abs(items_sum - raw_total) <= max(0.5, 0.05 * raw_total) or raw_total == 0):
                    has_item_prices = True
                elif all(float(it.get("total") or 0.0) > 0 for it in valid_items):
                    has_item_prices = True

            # Build list of rows to render for this receipt
            if len(valid_items) <= 1 or not has_item_prices:
                clean_qty = valid_items[0]["qty"] if (valid_items and valid_items[0].get("qty")) else (raw_qty or 1)
                clean_desc = valid_items[0]["name"] if (len(valid_items) == 1) else r_desc
                rows_to_render = [
                    {
                        "desc": clean_desc,
                        "qty": clean_qty,
                        "total_usd": total_usd,
                        "vat_usd": vat_usd,
                        "taxable_usd": taxable_usd,
                        "has_amounts": True,
                    }
                ]
            else:
                rows_to_render = []
                for it_idx, it in enumerate(valid_items):
                    it_qty = it.get("qty", 1)
                    it_desc = it["name"]

                    # Directly extract item amount - no fake ratio calculations from total
                    it_raw_total = float(it.get("total") or 0.0)
                    if it_raw_total <= 0 and it.get("unitPrice") is not None and float(it.get("unitPrice") or 0.0) > 0:
                        it_raw_total = float(it["unitPrice"]) * float(it_qty or 1)

                    it_tot_usd = it_raw_total if curr != "KHR" else (it_raw_total / exchange_rate)
                    ratio = (it_raw_total / raw_total) if raw_total > 0 else 1.0
                    it_vat_usd = vat_usd * ratio
                    it_taxable_usd = max(0.0, it_tot_usd - it_vat_usd) if it_vat_usd > 0 else it_tot_usd

                    rows_to_render.append({
                        "desc": it_desc,
                        "qty": it_qty,
                        "total_usd": it_tot_usd,
                        "vat_usd": it_vat_usd,
                        "taxable_usd": it_taxable_usd,
                        "has_amounts": True,
                    })

            start_item_row = current_row

            # Render rows in Excel
            for row_idx, item_row in enumerate(rows_to_render):
                ws.row_dimensions[current_row].height = 24

                # Header columns: populated on row 0, blank on subsequent item rows
                if row_idx == 0:
                    ws.cell(row=current_row, column=1, value=sanitize_excel_cell(format_receipt_date(r_date))).alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=2, value=sanitize_excel_cell(str(r_no))).alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=3, value=sanitize_excel_cell(str(r_client))).alignment = Alignment(horizontal="left", vertical="center", indent=1)
                    ws.cell(row=current_row, column=4, value=sanitize_excel_cell(str(r_tin) if has_tin else "")).alignment = Alignment(horizontal="center", vertical="center")
                else:
                    ws.cell(row=current_row, column=1, value="").alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=2, value="").alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=3, value="").alignment = Alignment(horizontal="left", vertical="center", indent=1)
                    ws.cell(row=current_row, column=4, value="").alignment = Alignment(horizontal="center", vertical="center")

                # S5: Description & S6: Qty
                ws.cell(row=current_row, column=5, value=sanitize_excel_cell(str(item_row["desc"]))).alignment = Alignment(horizontal="left", vertical="center", indent=1)
                qty_display = item_row["qty"] if item_row["qty"] != "" else 1
                ws.cell(row=current_row, column=6, value=qty_display).alignment = Alignment(horizontal="center", vertical="center")

                # S7-S13: Amounts (individual item price per row)
                s7_exemption = None
                s8_export = None
                s9_b2b_val = None
                s10_b2b_vat = None
                s11_b2c_val = None
                s12_b2c_vat = None

                row_tot = item_row["total_usd"]
                row_vat = item_row["vat_usd"]
                row_taxable = item_row["taxable_usd"]

                if is_export:
                    s8_export = row_tot
                elif row_vat == 0:
                    s7_exemption = row_tot
                elif has_tin:
                    s9_b2b_val = row_taxable
                    s10_b2b_vat = row_vat
                else:
                    s11_b2c_val = row_taxable
                    s12_b2c_vat = row_vat

                amt_cols = [
                    (7, s7_exemption),
                    (8, s8_export),
                    (9, s9_b2b_val),
                    (10, s10_b2b_vat),
                    (11, s11_b2c_val),
                    (12, s12_b2c_vat),
                    (13, row_tot),
                ]
                for c_idx, val in amt_cols:
                    cell = ws.cell(row=current_row, column=c_idx)
                    if val is not None and val > 0:
                        cell.value = round(val, 2)
                        cell.number_format = "#,##0.00"
                        cell.alignment = Alignment(horizontal="right", vertical="center")
                    else:
                        cell.value = "-"
                        cell.alignment = Alignment(horizontal="center", vertical="center")

                for c_idx in range(1, 14):
                    c_cell = ws.cell(row=current_row, column=c_idx)
                    c_cell.font = data_font
                    c_cell.border = grid_border

                current_row += 1

            # Vertically merge S1, S2, S3, S4 across multi-item rows
            end_item_row = current_row - 1
            if end_item_row > start_item_row:
                for col_c in range(1, 5):
                    ws.merge_cells(start_row=start_item_row, start_column=col_c, end_row=end_item_row, end_column=col_c)
                    for r_m in range(start_item_row, end_item_row + 1):
                        cell = ws.cell(row=r_m, column=col_c)
                        cell.border = grid_border
                        cell.alignment = Alignment(horizontal="center" if col_c in (1, 2, 4) else "left", vertical="center")

    last_data_row = max(11, current_row - 1)

    # Row N+1: Yellow Total in USD
    usd_row = current_row
    ws.row_dimensions[usd_row].height = 24
    ws.merge_cells(start_row=usd_row, start_column=1, end_row=usd_row, end_column=6)
    usd_label = ws.cell(row=usd_row, column=1, value="សរុបជាដុល្លារ (Total in USD)")
    usd_label.font = total_font
    usd_label.alignment = Alignment(horizontal="center", vertical="center")

    for col_idx in range(1, 7):
        ws.cell(row=usd_row, column=col_idx).fill = yellow_fill
        ws.cell(row=usd_row, column=col_idx).border = grid_border

    # S7: Nil or Sum
    cell_s7 = ws.cell(row=usd_row, column=7)
    cell_s7.value = f"=IF(SUM(G11:G{last_data_row})>0, SUM(G11:G{last_data_row}), \"គ្មាន (Nil)\")"
    cell_s7.number_format = "#,##0.00"

    # S8 to S13 Sum formulas
    for col_idx, col_letter in enumerate(["H", "I", "J", "K", "L", "M"], start=8):
        c = ws.cell(row=usd_row, column=col_idx)
        c.value = f"=SUM({col_letter}11:{col_letter}{last_data_row})"
        c.number_format = "#,##0.00"

    for col_idx in range(7, 14):
        c = ws.cell(row=usd_row, column=col_idx)
        c.font = total_font
        c.fill = yellow_fill
        c.border = grid_border
        c.alignment = Alignment(horizontal="right", vertical="center")

    # Row N+2: Yellow Total in KHR (multiplied by exchange rate in $L$7)
    khr_row = current_row + 1
    ws.row_dimensions[khr_row].height = 24
    ws.merge_cells(start_row=khr_row, start_column=1, end_row=khr_row, end_column=6)
    khr_label = ws.cell(row=khr_row, column=1, value="សរុបជារៀល (Total in KHR)")
    khr_label.font = total_font
    khr_label.alignment = Alignment(horizontal="center", vertical="center")

    for col_idx in range(1, 7):
        ws.cell(row=khr_row, column=col_idx).fill = yellow_fill
        ws.cell(row=khr_row, column=col_idx).border = double_bottom_border

    # S7: Nil or Formula
    cell_khr_s7 = ws.cell(row=khr_row, column=7)
    cell_khr_s7.value = f"=IF(ISNUMBER(G{usd_row}), G{usd_row}*$L$7, \"គ្មាន (Nil)\")"
    cell_khr_s7.number_format = "#,##0"

    # S8 to S13 multiplied by $L$7
    for col_idx, col_letter in enumerate(["H", "I", "J", "K", "L", "M"], start=8):
        c = ws.cell(row=khr_row, column=col_idx)
        c.value = f"={col_letter}{usd_row}*$L$7"
        c.number_format = "#,##0"

    for col_idx in range(7, 14):
        c = ws.cell(row=khr_row, column=col_idx)
        c.font = total_font
        c.fill = yellow_fill
        c.border = double_bottom_border
        c.alignment = Alignment(horizontal="right", vertical="center")

    # Sign-off Block (Date, Signature & Stamp)
    footer_row = khr_row + 2
    ws.merge_cells(start_row=footer_row, start_column=9, end_row=footer_row, end_column=13)
    sign_date = ws.cell(row=footer_row, column=9, value="ធ្វើនៅ ភ្នំពេញ ថ្ងៃទី.......... ខែ.......... ឆ្នាំ..........")
    sign_date.font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")
    sign_date.alignment = Alignment(horizontal="center", vertical="center")

    ws.merge_cells(start_row=footer_row + 1, start_column=9, end_row=footer_row + 1, end_column=13)
    sign_title = ws.cell(row=footer_row + 1, column=9, value="ហត្ថលេខា និងត្រា (Signature & Stamp)")
    sign_title.font = Font(name=FONT_MUOL, size=8.5, color="333333")
    sign_title.alignment = Alignment(horizontal="center", vertical="center")

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output


def generate_gdt_purchase_record_excel(
    receipts: list,
    company_name: str = "",
    company_name_km: str = "",
    tin: str = "",
    address: str = "",
    month_year: str = "",
    exchange_rate: float = 4100.0,
    salary_exchange_rate: Optional[float] = None,
) -> io.BytesIO:
    """
    Generates the official Cambodian GDT Monthly Purchase Record (សៀវភៅកត់ត្រាការទិញ)
    in full A4 Landscape orientation, exactly replicating the official standard GDT tax format:
    - 12 standard columns: P1 to P12
    - P1-P6: Invoice Details (Date, Inv #, Supplier, Supplier VAT TIN, Description, Qty)
    - P7: Non-taxable Purchases / Without VAT Invoice (ការទិញមិនជាប់អាករ ឬការទិញគ្មានវិក្កយបត្រ)
    - P8-P9: Taxable Imports (ការនាំចូល - តម្លៃជាប់អាករ & 10% Input VAT)
    - P10-P11: Taxable Local Purchases from VAT-registered suppliers (ការទិញក្នុងស្រុក - តម្លៃជាប់អាករ & 10% Input VAT)
    - P12: Total Inclusive of VAT (សរុបការទិញរួមបញ្ចូលទាំងអាករ) - highlighted in bold red
    - Yellow Summary Rows in USD and KHR (using live NBC exchange rates)
    - Typography: Khmer OS Muol Light for official titles, Khmer OS Siemreap for body/tables
    - Page setup: A4 Landscape, fit-to-width for 1-page wide printing
    """
    wb = Workbook()
    ws = wb.active
    ws.title = "Purchase Record"
    ws.views.sheetView[0].showGridLines = True

    # Page setup: Standard A4 Landscape
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    # Fonts - Official Cambodian GDT Tax Standard
    FONT_MUOL = "Khmer OS Muol Light"
    FONT_SIEMREAP = "Khmer OS Siemreap"

    title_muol_font = Font(name=FONT_MUOL, size=11, bold=True, color="1F1916")
    co_title_font = Font(name=FONT_SIEMREAP, size=12, bold=True, color="1F1916")
    period_font = Font(name=FONT_SIEMREAP, size=10, bold=True, color="4A3E39")
    label_bold_font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")
    label_font = Font(name=FONT_SIEMREAP, size=9, color="333333")
    header_font = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="000000")
    code_font = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="1F1916")
    code_font_red = Font(name=FONT_SIEMREAP, size=8.5, bold=True, color="C00000")
    data_font = Font(name=FONT_SIEMREAP, size=9, color="1F1916")
    total_font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")

    # Borders
    thin_side = Side(style="thin", color="000000")
    grid_border = Border(top=thin_side, left=thin_side, right=thin_side, bottom=thin_side)
    double_bottom_border = Border(top=thin_side, left=thin_side, right=thin_side, bottom=Side(style="double", color="000000"))

    # Fills
    header_fill = PatternFill(start_color="F9F7F5", end_color="F9F7F5", fill_type="solid")
    code_fill = PatternFill(start_color="F2EFE9", end_color="F2EFE9", fill_type="solid")
    yellow_fill = PatternFill(start_color="FFF2CC", end_color="FFF2CC", fill_type="solid")

    # Column Widths (Cols A to L -> P1 to P12)
    col_widths = {
        "A": 11,  # P1: Date
        "B": 15,  # P2: Rec/Inv
        "C": 25,  # P3: Suppliers
        "D": 17,  # P4: VAT no
        "E": 26,  # P5: Description
        "F": 7,   # P6: Qty
        "G": 15,  # P7: Purchase (Non-VAT / exempt)
        "H": 12,  # P8: Import (Taxable)
        "I": 10,  # P9: VAT
        "J": 14,  # P10: Local Pur (Taxable)
        "K": 10,  # P11: VAT
        "L": 16,  # P12: Total (VAT incl)
    }
    for col_letter, width in col_widths.items():
        ws.column_dimensions[col_letter].width = width

    # Row 1-4: Header Block
    ws.row_dimensions[1].height = 24
    ws.merge_cells("A1:L1")
    ws["A1"] = sanitize_excel_cell(company_name_km or company_name or "")
    ws["A1"].font = title_muol_font
    ws["A1"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[2].height = 24
    ws.merge_cells("A2:L2")
    ws["A2"] = sanitize_excel_cell(company_name if company_name_km else "")
    ws["A2"].font = co_title_font
    ws["A2"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[3].height = 26
    ws.merge_cells("A3:L3")
    ws["A3"] = "សៀវភៅកត់ត្រាការទិញ ( PURCHASE RECORD )"
    ws["A3"].font = title_muol_font
    ws["A3"].alignment = Alignment(horizontal="center", vertical="center")

    ws.row_dimensions[4].height = 20
    ws.merge_cells("A4:L4")
    ws["A4"] = sanitize_excel_cell(month_year or "")
    ws["A4"].font = period_font
    ws["A4"].alignment = Alignment(horizontal="center", vertical="center")

    # Row 6: Address & TIN
    ws.row_dimensions[6].height = 20
    ws["A6"] = "អាសយដ្ឋាន:"
    ws["A6"].font = label_bold_font
    ws["B6"] = sanitize_excel_cell(address or "")
    ws["B6"].font = label_font

    ws["I6"] = "លេខអត្តសញ្ញាណកម្មអាករលើតម្លៃបន្ថែម TIN"
    ws["I6"].font = label_bold_font
    ws["L6"] = sanitize_excel_cell(tin or "")
    ws["L6"].font = Font(name=FONT_SIEMREAP, size=9.5, bold=True, color="000000")
    ws["L6"].alignment = Alignment(horizontal="right", vertical="center")

    # Row 7: Salary Exchange Rate
    ws.row_dimensions[7].height = 19
    ws["I7"] = "Salary Exchange Rate"
    ws["I7"].font = label_font
    ws["L7"] = float(salary_exchange_rate or exchange_rate or 4100.0)
    ws["L7"].font = Font(name=FONT_SIEMREAP, size=9, color="333333")
    ws["L7"].number_format = "#,##0"
    ws["L7"].alignment = Alignment(horizontal="right", vertical="center")

    # Row 8: Average Exchange Rate
    ws.row_dimensions[8].height = 20
    ws["I8"] = "Average Exchange Rate"
    ws["I8"].font = label_bold_font
    ws["L8"] = float(exchange_rate or 4100.0)
    ws["L8"].font = Font(name=FONT_SIEMREAP, size=9.5, bold=True, color="000000")
    ws["L8"].number_format = "#,##0"
    ws["L8"].alignment = Alignment(horizontal="right", vertical="center")

    # -----------------------------------------------------------------
    # Official Cambodian GDT Purchase Record 4-Level Table Headers
    # Replicating the exact layout from Images 1, 2, 3:
    # Row 9: Level 1 (វិក្កយបត្រ, ការទិញ)
    # Row 10: Level 2 (Sub-headers for invoice & purchase categories)
    # Row 11: Level 3 (ការនាំចូល, ការទិញក្នុងស្រុក)
    # Row 12: Level 4 (Sub-headers & English labels)
    # Row 13: Level 5 (Column codes P1 to P12)
    # -----------------------------------------------------------------

    ws.row_dimensions[9].height = 24
    ws.row_dimensions[10].height = 22
    ws.row_dimensions[11].height = 22
    ws.row_dimensions[12].height = 36
    ws.row_dimensions[13].height = 20

    # Ensure all header cells have background fill and borders
    for r_idx in range(9, 14):
        for c_idx in range(1, 13):
            cell = ws.cell(row=r_idx, column=c_idx)
            cell.fill = header_fill if r_idx < 13 else code_fill
            cell.border = grid_border

    # Level 1 Headers (Row 9)
    # 1. វិក្កយបត្រ (Cols A to E -> 1 to 5)
    ws.merge_cells("A9:E9")
    ws["A9"] = "វិក្កយបត្រ"
    ws["A9"].font = header_font
    ws["A9"].alignment = Alignment(horizontal="center", vertical="center")

    # 2. បរិមាណ / Qty (Col F -> 6) spans Rows 9 to 12
    ws.merge_cells("F9:F12")
    ws["F9"] = "បរិមាណ\n\nQty"
    ws["F9"].font = header_font
    ws["F9"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # 3. ការទិញ (Cols G to K -> 7 to 11)
    ws.merge_cells("G9:K9")
    ws["G9"] = "ការទិញ"
    ws["G9"].font = header_font
    ws["G9"].alignment = Alignment(horizontal="center", vertical="center")

    # 4. សរុបការទិញបូកបញ្ចូលទាំងអាករ / Total(VAT incl) (Col L -> 12) spans Rows 9 to 12
    ws.merge_cells("L9:L12")
    ws["L9"] = "សរុបការទិញបូកបញ្ចូល\nទាំងអាករ\n\nTotal(VAT incl)"
    ws["L9"].font = header_font
    ws["L9"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Level 2 Headers (under វិក្កយបត្រ Cols A to E -> span Rows 10 to 12)
    inv_sub_headers = [
        ("A", "ថ្ងៃខែ\n\nDate"),
        ("B", "លេខវិក្កយបត្រ\n\nRec/Inv"),
        ("C", "អ្នកផ្គត់ផ្គង់\n\nSuppliers"),
        ("D", "លេខ អតប\n\nVAT no"),
        ("E", "សេចក្តីបរិយាយ\n\nDescription"),
    ]
    for col_let, text in inv_sub_headers:
        ws.merge_cells(f"{col_let}10:{col_let}12")
        ws[f"{col_let}10"] = text
        ws[f"{col_let}10"].font = header_font
        ws[f"{col_let}10"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Level 2 under ការទិញ (Row 10):
    # Col G (7) spans Rows 10 to 12
    ws.merge_cells("G10:G12")
    ws["G10"] = "ការទិញមិនជាប់អាករ ឬ\nការទិញគ្មានឥណទាន\n\nPurchase"
    ws["G10"].font = header_font
    ws["G10"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Cols H to K (8 to 11) on Row 10: ការទិញជាប់អាករ
    ws.merge_cells("H10:K10")
    ws["H10"] = "ការទិញជាប់អាករ"
    ws["H10"].font = header_font
    ws["H10"].alignment = Alignment(horizontal="center", vertical="center")

    # Level 3 under ការទិញជាប់អាករ (Row 11):
    # Cols H & I (8 & 9): ការនាំចូល
    ws.merge_cells("H11:I11")
    ws["H11"] = "ការនាំចូល"
    ws["H11"].font = header_font
    ws["H11"].alignment = Alignment(horizontal="center", vertical="center")

    # Cols J & K (10 & 11): ការទិញក្នុងស្រុក
    ws.merge_cells("J11:K11")
    ws["J11"] = "ការទិញក្នុងស្រុក"
    ws["J11"].font = header_font
    ws["J11"].alignment = Alignment(horizontal="center", vertical="center")

    # Level 4 under ការនាំចូល & ការទិញក្នុងស្រុក (Row 12):
    ws["H12"] = "តម្លៃជាប់អាករ\n\nImport"
    ws["H12"].font = header_font
    ws["H12"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    ws["I12"] = "អាករ\n\nVAT"
    ws["I12"].font = header_font
    ws["I12"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    ws["J12"] = "តម្លៃជាប់អាករ\n\nLocal Pur"
    ws["J12"].font = header_font
    ws["J12"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    ws["K12"] = "អាករ\n\nVAT"
    ws["K12"].font = header_font
    ws["K12"].alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)

    # Level 5: Column Reference Codes (Row 13: P1 to P12)
    for idx in range(1, 13):
        code_str = f"P{idx}"
        cell = ws.cell(row=13, column=idx, value=code_str)
        cell.font = code_font_red if idx == 12 else code_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.fill = code_fill

    # Filter Expense receipts (exclude Income receipts)
    expense_receipts = []
    for r in receipts:
        if isinstance(r, dict):
            rtype = r.get("type") or "EXPENSE"
            if rtype != "INCOME":
                expense_receipts.append(r)
        else:
            if (getattr(r, "type", None) or "EXPENSE") != "INCOME":
                expense_receipts.append(r)

    # Sort chronologically by date
    expense_receipts.sort(key=_receipt_date_key)

    # Populate Data Rows starting at Row 14
    current_row = 14
    if not expense_receipts:
        # Provide 1 clean empty template row
        ws.row_dimensions[14].height = 24
        for c_idx in range(1, 13):
            c_cell = ws.cell(row=14, column=c_idx, value="-" if c_idx >= 7 else "")
            c_cell.font = data_font
            c_cell.border = grid_border
            c_cell.alignment = Alignment(horizontal="center", vertical="center")
        current_row = 15
    else:
        for r in expense_receipts:
            if isinstance(r, dict):
                r_date = r.get("date", "—")
                r_no = r.get("receiptNo") or r.get("receipt_no") or "—"
                r_vendor = r.get("payee") or r.get("vendor") or "—"
                r_tin = r.get("vendorTin") or r.get("vendor_tin") or ""
                r_desc = r.get("description") or r.get("note") or "Purchase expense"
                raw_qty = r.get("qty", "")
                raw_total = float(r.get("total", 0.0) or 0.0)
                raw_vat = float(r.get("vat", 0.0) or 0.0)
                raw_excl = float(r.get("amountExclVat", 0.0) or 0.0)
                curr = (r.get("currency") or "USD").upper()
                is_import = "import" in r_desc.lower() or "នាំចូល" in r_desc
            else:
                r_date = r.date or "—"
                r_no = r.receipt_no or "—"
                r_vendor = r.payee or "—"
                r_tin = r.vendor_tin or ""
                r_desc = r.description or "Purchase expense"
                raw_qty = ""
                raw_total = float(r.total or 0.0)
                raw_vat = float(r.vat or 0.0)
                raw_excl = float(r.amount_excl_vat or 0.0)
                curr = (r.currency or "USD").upper()
                is_import = "import" in (r_desc or "").lower()

            # Convert to USD base if entered in KHR
            if curr == "KHR":
                total_usd = raw_total / exchange_rate
                vat_usd = raw_vat / exchange_rate if raw_vat > 0 else 0.0
                excl_usd = raw_excl / exchange_rate if raw_excl > 0 else (total_usd - vat_usd)
            else:
                total_usd = raw_total
                vat_usd = raw_vat
                excl_usd = raw_excl if raw_excl > 0 else (total_usd - vat_usd)

            has_valid_tin = bool(r_tin and len(str(r_tin).strip()) >= 5 and str(r_tin).strip() not in ("—", "-", ""))

            # Extract any line items
            valid_items = extract_items_from_receipt(r)

            # Check if all items have separate line totals that sum to approximately raw_total
            has_item_prices = False
            if len(valid_items) > 1:
                for it in valid_items:
                    it_tot = float(it.get("total") or 0.0)
                    it_up = float(it.get("unitPrice") or 0.0) if it.get("unitPrice") is not None else 0.0
                    it_q = float(it.get("qty", 1) or 1)
                    if it_tot <= 0 and it_up > 0:
                        it["total"] = round(it_up * it_q, 2)

                items_sum = sum(float(it.get("total") or 0.0) for it in valid_items)
                if items_sum > 0 and (abs(items_sum - raw_total) <= max(0.5, 0.05 * raw_total) or raw_total == 0):
                    has_item_prices = True
                elif all(float(it.get("total") or 0.0) > 0 for it in valid_items):
                    has_item_prices = True

            # Build list of rows to render for this receipt
            if len(valid_items) <= 1 or not has_item_prices:
                clean_qty = valid_items[0]["qty"] if (valid_items and valid_items[0].get("qty")) else (raw_qty or "")
                clean_desc = valid_items[0]["name"] if (len(valid_items) == 1) else r_desc
                rows_to_render = [
                    {
                        "desc": clean_desc,
                        "qty": clean_qty,
                        "total_usd": total_usd,
                        "vat_usd": vat_usd,
                        "excl_usd": excl_usd,
                        "has_amounts": True,
                    }
                ]
            else:
                rows_to_render = []
                for it_idx, it in enumerate(valid_items):
                    it_qty = it.get("qty", 1)
                    it_desc = it["name"]

                    # Directly extract item amount - no fake ratio calculations from total
                    it_raw_total = float(it.get("total") or 0.0)
                    if it_raw_total <= 0 and it.get("unitPrice") is not None and float(it.get("unitPrice") or 0.0) > 0:
                        it_raw_total = float(it["unitPrice"]) * float(it_qty or 1)

                    it_tot_usd = it_raw_total if curr != "KHR" else (it_raw_total / exchange_rate)
                    ratio = (it_raw_total / raw_total) if raw_total > 0 else 1.0
                    it_vat_usd = vat_usd * ratio
                    it_excl_usd = it_tot_usd - it_vat_usd

                    rows_to_render.append({
                        "desc": it_desc,
                        "qty": it_qty,
                        "total_usd": it_tot_usd,
                        "vat_usd": it_vat_usd,
                        "excl_usd": it_excl_usd,
                        "has_amounts": True,
                    })

            start_item_row = current_row

            # Render rows in Excel
            for row_idx, item_row in enumerate(rows_to_render):
                ws.row_dimensions[current_row].height = 24

                # Populate invoice headers
                if row_idx == 0:
                    ws.cell(row=current_row, column=1, value=sanitize_excel_cell(format_receipt_date(r_date))).alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=2, value=sanitize_excel_cell(str(r_no))).alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=3, value=sanitize_excel_cell(str(r_vendor))).alignment = Alignment(horizontal="left", vertical="center")
                    ws.cell(row=current_row, column=4, value=sanitize_excel_cell(str(r_tin)) if r_tin else "").alignment = Alignment(horizontal="center", vertical="center")
                else:
                    ws.cell(row=current_row, column=1, value="").alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=2, value="").alignment = Alignment(horizontal="center", vertical="center")
                    ws.cell(row=current_row, column=3, value="").alignment = Alignment(horizontal="left", vertical="center")
                    ws.cell(row=current_row, column=4, value="").alignment = Alignment(horizontal="center", vertical="center")

                # P5: Description & P6: Qty
                ws.cell(row=current_row, column=5, value=sanitize_excel_cell(str(item_row["desc"]))).alignment = Alignment(horizontal="left", vertical="center")
                qty_display = item_row["qty"] if item_row["qty"] != "" else ""
                ws.cell(row=current_row, column=6, value=qty_display).alignment = Alignment(horizontal="center", vertical="center")

                # P7-P12: Amounts (Individual price per item row)
                p7_non_vat = None
                p8_import_base = None
                p9_import_vat = None
                p10_local_base = None
                p11_local_vat = None

                row_tot = item_row["total_usd"]
                row_vat = item_row["vat_usd"]
                row_excl = item_row["excl_usd"]

                if is_import:
                    p8_import_base = row_excl
                    p9_import_vat = row_vat
                elif has_valid_tin and (row_vat > 0 or row_excl < row_tot):
                    p10_local_base = row_excl
                    p11_local_vat = row_vat if row_vat > 0 else round(row_excl * 0.10, 2)
                else:
                    p7_non_vat = row_tot

                amt_cols = [
                    (7, p7_non_vat),
                    (8, p8_import_base),
                    (9, p9_import_vat),
                    (10, p10_local_base),
                    (11, p11_local_vat),
                    (12, row_tot),
                ]
                for c_idx, val in amt_cols:
                    cell = ws.cell(row=current_row, column=c_idx)
                    if val is not None and val > 0:
                        cell.value = round(val, 2)
                        cell.number_format = "#,##0.00"
                        cell.alignment = Alignment(horizontal="right", vertical="center")
                    else:
                        cell.value = "-"
                        cell.alignment = Alignment(horizontal="center", vertical="center")

                for c_idx in range(1, 13):
                    c_cell = ws.cell(row=current_row, column=c_idx)
                    c_cell.font = data_font
                    c_cell.border = grid_border

                current_row += 1

            # Vertically merge P1, P2, P3, P4 across the multi-item rows for this invoice
            end_item_row = current_row - 1
            if end_item_row > start_item_row:
                for col_c in range(1, 5):
                    ws.merge_cells(start_row=start_item_row, start_column=col_c, end_row=end_item_row, end_column=col_c)
                    for r_m in range(start_item_row, end_item_row + 1):
                        cell = ws.cell(row=r_m, column=col_c)
                        cell.border = grid_border
                        cell.alignment = Alignment(horizontal="center" if col_c in (1, 2, 4) else "left", vertical="center")

    last_data_row = max(14, current_row - 1)

    # Row N+1: Yellow Total in USD
    usd_row = current_row
    ws.row_dimensions[usd_row].height = 24
    ws.merge_cells(start_row=usd_row, start_column=1, end_row=usd_row, end_column=6)
    usd_label = ws.cell(row=usd_row, column=1, value="សរុបជាដុល្លារ (Total in USD)")
    usd_label.font = total_font
    usd_label.alignment = Alignment(horizontal="center", vertical="center")

    for col_idx in range(1, 7):
        ws.cell(row=usd_row, column=col_idx).fill = yellow_fill
        ws.cell(row=usd_row, column=col_idx).border = grid_border

    # P7 (Col G): Sum of non-taxable purchases
    c_p7 = ws.cell(row=usd_row, column=7)
    c_p7.value = f"=SUM(G14:G{last_data_row})"
    c_p7.number_format = "#,##0.00"

    # P8 & P9 (Cols H & I): Imports (Sum or Nil)
    for c_idx, col_letter in [(8, "H"), (9, "I")]:
        c = ws.cell(row=usd_row, column=c_idx)
        c.value = f"=IF(SUM({col_letter}14:{col_letter}{last_data_row})>0, SUM({col_letter}14:{col_letter}{last_data_row}), \"គ្មាន (Nil)\")"
        c.number_format = "#,##0.00"

    # P10, P11, P12 (Cols J, K, L): Local Pur Base, VAT, Total
    for c_idx, col_letter in [(10, "J"), (11, "K"), (12, "L")]:
        c = ws.cell(row=usd_row, column=c_idx)
        c.value = f"=SUM({col_letter}14:{col_letter}{last_data_row})"
        c.number_format = "#,##0.00"

    for col_idx in range(7, 13):
        c = ws.cell(row=usd_row, column=col_idx)
        c.font = total_font
        c.fill = yellow_fill
        c.border = grid_border
        c.alignment = Alignment(horizontal="right", vertical="center")

    # Row N+2: Yellow Total in KHR (multiplied by Average Exchange Rate in $L$8)
    khr_row = current_row + 1
    ws.row_dimensions[khr_row].height = 24
    ws.merge_cells(start_row=khr_row, start_column=1, end_row=khr_row, end_column=6)
    khr_label = ws.cell(row=khr_row, column=1, value="សរុបជារៀល (Total in KHR)")
    khr_label.font = total_font
    khr_label.alignment = Alignment(horizontal="center", vertical="center")

    for col_idx in range(1, 7):
        ws.cell(row=khr_row, column=col_idx).fill = yellow_fill
        ws.cell(row=khr_row, column=col_idx).border = double_bottom_border

    # P7 in KHR
    c_khr_p7 = ws.cell(row=khr_row, column=7)
    c_khr_p7.value = f"=G{usd_row}*$L$8"
    c_khr_p7.number_format = "#,##0"

    # P8 & P9 in KHR (Nil or multiplied)
    for c_idx, col_letter in [(8, "H"), (9, "I")]:
        c = ws.cell(row=khr_row, column=c_idx)
        c.value = f"=IF(ISNUMBER({col_letter}{usd_row}), {col_letter}{usd_row}*$L$8, \"គ្មាន (Nil)\")"
        c.number_format = "#,##0"

    # P10, P11, P12 in KHR
    for c_idx, col_letter in [(10, "J"), (11, "K"), (12, "L")]:
        c = ws.cell(row=khr_row, column=c_idx)
        c.value = f"={col_letter}{usd_row}*$L$8"
        c.number_format = "#,##0"

    for col_idx in range(7, 13):
        c = ws.cell(row=khr_row, column=col_idx)
        c.font = total_font
        c.fill = yellow_fill
        c.border = double_bottom_border
        c.alignment = Alignment(horizontal="right", vertical="center")

    # Sign-off Block on Right
    footer_row = khr_row + 2
    ws.merge_cells(start_row=footer_row, start_column=8, end_row=footer_row, end_column=12)
    sign_date = ws.cell(row=footer_row, column=8, value="ធ្វើនៅ ភ្នំពេញ ថ្ងៃទី.......... ខែ.......... ឆ្នាំ..........")
    sign_date.font = Font(name=FONT_SIEMREAP, size=9, bold=True, color="1F1916")
    sign_date.alignment = Alignment(horizontal="center", vertical="center")

    ws.merge_cells(start_row=footer_row + 1, start_column=8, end_row=footer_row + 1, end_column=12)
    sign_title = ws.cell(row=footer_row + 1, column=8, value="ហត្ថលេខា និងត្រា (Signature & Stamp)")
    sign_title.font = Font(name=FONT_MUOL, size=8.5, color="333333")
    sign_title.alignment = Alignment(horizontal="center", vertical="center")

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output
