import io
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from typing import List
from app.models.entities import Receipt
from app.core.sanitize import sanitize_excel_cell


def generate_expense_ledger_excel(receipts: List[Receipt], approver_default: str = "Workspace Approver") -> io.BytesIO:
    """
    Generates a Cambodian-standard formatted Excel ledger with:
    1. Signature deep burgundy header row (#7A222B)
    2. Protection against CSV/Formula Injection attacks (CWE-1236)
    3. Proper KHR/USD number formats and colors
    4. Real Excel SUM formula footer row for accountant audits
    """
    wb = Workbook()
    ws = wb.active
    ws.title = "Expense Ledger"
    ws.views.sheetView[0].showGridLines = True

    headers = [
        ("No.", 8),
        ("Date", 14),
        ("Receipt no.", 16),
        ("Payee", 26),
        ("Vendor TIN", 18),
        ("Description", 26),
        ("Claimant", 18),
        ("Department", 18),
        ("Project / budget line", 24),
        ("Expense code", 16),
        ("Payment method", 16),
        ("Currency", 10),
        ("Rate", 10),
        ("Amount excl. VAT", 18),
        ("VAT", 14),
        ("Total", 16),
        ("Total (KHR equiv.)", 20),
        ("Status", 14),
        ("Approved by", 18),
    ]

    # Set column widths
    for idx, (header_name, col_width) in enumerate(headers, start=1):
        col_letter = get_column_letter(idx)
        ws.column_dimensions[col_letter].width = col_width

    # Header Row Styling
    burgundy_fill = PatternFill(start_color="7A222B", end_color="7A222B", fill_type="solid")
    header_font = Font(name="Segoe UI", size=10, bold=True, color="FFFFFF")
    thin_border_side = Side(style="thin", color="5A1820")
    medium_bottom_side = Side(style="medium", color="5A1820")
    header_border = Border(top=thin_border_side, left=thin_border_side, right=thin_border_side, bottom=medium_bottom_side)

    ws.row_dimensions[1].height = 26
    for col_idx, (header_name, _) in enumerate(headers, start=1):
        cell = ws.cell(row=1, column=col_idx, value=header_name)
        cell.fill = burgundy_fill
        cell.font = header_font
        cell.border = header_border
        if col_idx in (13, 14, 15, 16, 17):  # Numeric headers right aligned
            cell.alignment = Alignment(vertical="center", horizontal="right")
        else:
            cell.alignment = Alignment(vertical="center", horizontal="left")

    # Data Rows
    zebra_fill = PatternFill(start_color="FDFBF8", end_color="FDFBF8", fill_type="solid")
    data_border_side = Side(style="thin", color="EFE8DE")
    data_border = Border(bottom=data_border_side, right=data_border_side)

    current_row = 2
    for idx, r in enumerate(receipts):
        ws.row_dimensions[current_row].height = 22
        is_even = (idx % 2 == 0)

        if isinstance(r, dict):
            claimant_val = r.get("claimant")
            claimant_name = claimant_val.get("name", "—") if isinstance(claimant_val, dict) else (claimant_val or "—")
            approved_by_val = r.get("approvedBy") or r.get("approved_by")
            approved_by_name = approved_by_val.get("name", "—") if isinstance(approved_by_val, dict) else (approver_default if r.get("status") == "APPROVED" else "—")
            
            date_val = str(r.get("date") or "—")
            receipt_no_val = str(r.get("receiptNo") or r.get("receipt_no") or "—")
            payee_val = str(r.get("payee") or "—")
            vendor_tin_val = str(r.get("vendorTin") or r.get("vendor_tin") or "—")
            description_val = str(r.get("description") or "—")
            department_val = str(r.get("department") or "—")
            project_val = str(r.get("project") or "—")
            expense_code_val = str(r.get("expenseCode") or r.get("expense_code") or "—")
            payment_method_val = str(r.get("paymentMethod") or r.get("payment_method") or "—")
            currency_val = str(r.get("currency") or "KHR")
            rate_val = float(r.get("rate") or 4100)
            amount_excl_vat_val = float(r.get("amountExclVat") or r.get("amount_excl_vat") or 0)
            vat_val = float(r.get("vat") or 0)
            total_val = float(r.get("total") or 0)
            total_base_equiv_val = float(r.get("totalBaseEquiv") or r.get("total_base_equiv") or (total_val if currency_val == "KHR" else total_val * rate_val))
            status_val = str(r.get("status") or "APPROVED")
        else:
            claimant_name = r.claimant.name if r.claimant and r.claimant.name else "—"
            approved_by_name = r.approved_by.name if r.approved_by and r.approved_by.name else (approver_default if r.status == "APPROVED" else "—")
            date_val = r.date or "—"
            receipt_no_val = r.receipt_no or "—"
            payee_val = r.payee or "—"
            vendor_tin_val = r.vendor_tin or "—"
            description_val = r.description or "—"
            department_val = r.department or "—"
            project_val = r.project or "—"
            expense_code_val = r.expense_code or "—"
            payment_method_val = r.payment_method or "—"
            currency_val = r.currency
            rate_val = r.rate
            amount_excl_vat_val = r.amount_excl_vat
            vat_val = r.vat
            total_val = r.total
            total_base_equiv_val = r.total_base_equiv
            status_val = r.status

        row_values = [
            idx + 1,
            sanitize_excel_cell(date_val),
            sanitize_excel_cell(receipt_no_val),
            sanitize_excel_cell(payee_val),
            sanitize_excel_cell(vendor_tin_val),
            sanitize_excel_cell(description_val),
            sanitize_excel_cell(claimant_name),
            sanitize_excel_cell(department_val),
            sanitize_excel_cell(project_val),
            sanitize_excel_cell(expense_code_val),
            sanitize_excel_cell(payment_method_val),
            currency_val,
            rate_val,
            amount_excl_vat_val,
            vat_val,
            total_val,
            total_base_equiv_val,
            status_val,
            sanitize_excel_cell(approved_by_name),
        ]

        for col_idx, val in enumerate(row_values, start=1):
            cell = ws.cell(row=current_row, column=col_idx, value=val)
            cell.font = Font(name="Segoe UI", size=9.5)
            cell.border = data_border
            cell.alignment = Alignment(vertical="center")

            if is_even:
                cell.fill = zebra_fill

            # Format numbers
            if col_idx == 13:  # Rate
                cell.number_format = "#,##0"
                cell.alignment = Alignment(vertical="center", horizontal="right")
            elif col_idx in (14, 15):  # Amount excl VAT, VAT
                cell.number_format = "$#,##0.00" if currency_val == "USD" else "#,##0"
                cell.alignment = Alignment(vertical="center", horizontal="right")
            elif col_idx == 16:  # Total
                cell.number_format = "$#,##0.00" if currency_val == "USD" else "#,##0"
                cell.alignment = Alignment(vertical="center", horizontal="right")
                cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="1A73E8")
            elif col_idx == 17:  # Total KHR
                cell.number_format = "#,##0"
                cell.alignment = Alignment(vertical="center", horizontal="right")
                cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="137333")
            elif col_idx == 18:  # Status
                if status_val == "APPROVED":
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="137333")
                elif status_val == "REIMBURSED":
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="1A73E8")
                else:
                    cell.font = Font(name="Segoe UI", size=9.5, bold=True, color="D97706")

        current_row += 1

    # Summary Row with Formula
    last_data_row = current_row - 1
    if last_data_row >= 2:
        ws.row_dimensions[current_row].height = 26
        summary_fill = PatternFill(start_color="F5EFE6", end_color="F5EFE6", fill_type="solid")

        # Merge A:P for summary label
        ws.merge_cells(start_row=current_row, start_column=1, end_row=current_row, end_column=16)
        label_cell = ws.cell(row=current_row, column=1, value="Total (KHR equivalent)")
        label_cell.font = Font(name="Segoe UI", size=10, bold=True, color="1F1916")
        label_cell.alignment = Alignment(vertical="center", horizontal="left", indent=1)
        label_cell.fill = summary_fill

        # Total KHR Formula cell (Column Q is 17)
        formula_cell = ws.cell(row=current_row, column=17, value=f"=SUM(Q2:Q{last_data_row})")
        formula_cell.font = Font(name="Segoe UI", size=11, bold=True, color="137333")
        formula_cell.number_format = '#,##0 "KHR"'
        formula_cell.alignment = Alignment(vertical="center", horizontal="right")
        formula_cell.fill = summary_fill

        # Style remaining columns
        for c_idx in (18, 19):
            ws.cell(row=current_row, column=c_idx).fill = summary_fill

    output = io.BytesIO()
    wb.save(output)
    output.seek(0)
    return output
