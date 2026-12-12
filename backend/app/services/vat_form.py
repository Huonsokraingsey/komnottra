"""
GDT's Form VAT 200 (Return for Value Added Tax), filled in: a preview the owner can check
and edit, and the PDF to print, sign, stamp and file.

  layout(pages)        every field's place on the form (points from the top-left of a
                       612×792 page), shared with the web preview so both look the same
  defaults(view)       the values from the VAT month view (vat_refund.month_view)
  check(...)           what's wrong or worth a second look: the form's own arithmetic, a
                       refund the business may not ask for, changes from Komnottra's figures
  build_pdf(...)       the template pages (images) with the values written on them, in Times
                       and the template's purple, like the printed form

The PDF is written here directly (no PDF library): two JPEG page images and text in the
PDF's built-in Times fonts. Those fonts carry Latin text only (WinAnsi); anything else
prints as "?", and check() says so.

Edits are kept per month (vat_form_edits) until the return is filed. Left blank on purpose,
for people: box 04 when there are entries, the owner's signature and seal, and "For Tax
Official".
"""
import json
import math
import re
import zlib
from datetime import date, datetime
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.config import settings
from app.core.billing_dates import today_kh
from app.core.dependencies import WorkspaceContext
from app.models.entities import VatFormEdit
from app.services.pdf_fonts import TIMES_BOLD, TIMES_ITALIC, TIMES_ROMAN
from app.services.vat_refund import CARRY_FORWARD, REFUND, VatError

PAGE_W, PAGE_H = 612.0, 792.0
INK = "#7030a0"                       # the template's purple
ASSETS = Path(__file__).resolve().parent.parent / "assets" / "vat200"
PAGE_IMAGES = ["/vat200/page-1.jpg", "/vat200/page-2.jpg"]   # the same images, for the web preview
ROWS, ROW_H = 10, 15.3                # rows per annex table, and their height
MAX_VALUE = 120
MAX_ANNEX_PAGES = 5                   # "Use separate sheets if the space is insufficient."

FONTS = {"r": TIMES_ROMAN, "b": TIMES_BOLD, "i": TIMES_ITALIC}
PDF_FONTS = {"r": ("F1", "Times-Roman"), "b": ("F2", "Times-Bold"), "i": ("F3", "Times-Italic")}

AMOUNT_BOXES = ["05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17", "18"]
# (box, right edge, baseline)
BOX_PLACES = {
    "05": (564.0, 326.1), "06": (438.0, 358.6), "07": (438.0, 375.7), "08": (564.0, 375.7),
    "09": (438.0, 392.6), "10": (564.0, 392.6), "11": (564.0, 409.6), "12": (438.0, 442.1),
    "13": (438.0, 459.1), "14": (438.0, 476.1), "15": (564.0, 476.1), "16": (564.0, 493.1),
    "17": (236.5, 526.0), "18": (564.0, 526.0),
}
TIN_CELLS = [394.0, 412.8, 432.2, 451.6, 471.0, 490.4, 509.8, 529.1, 548.5, 567.8]

# Annex tables: (column, label, kind, x, max width or None, align)
BOX20_COLS = [
    ("no", "No.", 57.5, 18, "center"), ("desc", "Description", 70, 93, "left"),
    ("qty", "Quantity", 186.5, 40, "center"), ("date", "Date of purchase", 248, 76, "center"),
    ("inv", "Invoice / customs no.", 291, 108, "left"), ("sup", "Supplier", 404, 56, "left"),
    ("tin", "Supplier TIN", 404, 56, "left"), ("value", "Value excl. VAT", 560, 96, "right"),
]
BOX21_COLS = [
    ("no", "No.", 57.5, 18, "center"), ("desc", "Description", 70, 93, "left"),
    ("qty", "Quantity", 186.5, 40, "center"), ("date", "Date of export", 248, 76, "center"),
    ("customs", "Customs declaration no.", 291, 108, "left"), ("exit", "Exit point", 404, 56, "left"),
    ("value", "Export value", 560, 96, "right"),
]
BOX22_COLS = [
    ("no", "No.", 57.5, 18, "center"), ("gdesc", "Goods", 70, 93, "left"),
    ("gqty", "Quantity", 192.5, 52, "center"), ("gvalue", "Goods value excl. VAT", 293, 72, "right"),
    ("sdesc", "Services", 299, 80, "left"), ("sinv", "Invoice No. to No.", 384, 76, "left"),
    ("svalue", "Services value excl. VAT", 560, 96, "right"),
]
TABLES = {"b20": (103.0, BOX20_COLS), "b21": (349.0, BOX21_COLS), "b22": (579.0, BOX22_COLS)}
# Totals: (table, value column, right edge, baseline)
TOTALS = [("b20", "value", 560, 268.5), ("b21", "value", 560, 515.5),
          ("b22", "gvalue", 293, 745.5), ("b22", "svalue", 560, 745.5)]


# ---------------------------------------------------------------------------
# Layout: where each field goes
# ---------------------------------------------------------------------------

def _f(key, label, group, page, x, y, size=9.5, font="r", align="left", max_w=None, kind="text", **extra):
    return {"key": key, "label": label, "group": group, "page": page, "x": x, "y": y, "size": size,
            "font": font, "align": align, "maxW": max_w, "kind": kind, **extra}


def annex_pages(fields: Dict[str, str]) -> int:
    """Pages of annexes needed: one per ten rows of the longest table (at least one)."""
    rows = [int(m.group(2)) for k in fields for m in [re.match(r"^(b2[012])_(\d+)_", k)] if m and fields[k]]
    return min(MAX_ANNEX_PAGES, max(1, math.ceil((max(rows) + 1) / ROWS) if rows else 1))


def layout(pages: int = 1) -> List[Dict[str, Any]]:
    out = [
        _f("tin", "TIN", "01 TIN", 0, 0, 182.5, 12, "b", "cells", kind="cells", cells=TIN_CELLS),
        _f("from_dd", "From day", "02 Period", 0, 86, 178.0, 10, "b", max_w=22),
        _f("from_mm", "From month", "02 Period", 0, 115, 178.0, 10, "b", max_w=22),
        _f("from_yyyy", "From year", "02 Period", 0, 154, 178.0, 10, "b", max_w=34),
        _f("to_dd", "To day", "02 Period", 0, 244, 178.0, 10, "b", max_w=22),
        _f("to_mm", "To month", "02 Period", 0, 282, 178.0, 10, "b", max_w=22),
        _f("to_yyyy", "To year", "02 Period", 0, 322, 178.0, 10, "b", max_w=34),
        _f("name", "Name of enterprise", "03 Enterprise", 0, 218, 206.0, 10, "b", max_w=340),
        _f("activity", "Business activities", "03 Enterprise", 0, 218, 221.5, max_w=340),
        _f("house", "Address: No.", "03 Enterprise", 0, 160, 236.5, max_w=48),
        _f("street", "Street", "03 Enterprise", 0, 252, 236.5, max_w=90),
        _f("group", "Group", "03 Enterprise", 0, 383, 236.5, max_w=28),
        _f("village", "Village", "03 Enterprise", 0, 455, 236.5, max_w=105),
        _f("sangkat", "Sangkat", "03 Enterprise", 0, 146, 252.5, max_w=80),
        _f("district", "District", "03 Enterprise", 0, 304, 252.5, max_w=100),
        _f("municipality", "Municipality", "03 Enterprise", 0, 484, 252.5, max_w=78),
        _f("phone", "Fax/Phone", "03 Enterprise", 0, 164, 268.5, max_w=96),
        _f("email", "E-mail", "03 Enterprise", 0, 342, 268.5, max_w=220),
        _f("box_04", "Box 04 (NIL if no purchases and no sales)", "04", 0, 371, 290.5, 10.5, "b", "center",
           max_w=50),
    ]
    for box in AMOUNT_BOXES:
        x, y = BOX_PLACES[box]
        out.append(_f(f"box_{box}", f"Box {box}", "Boxes 05–18", 0, x, y, 10.5, "b", "right", max_w=92,
                      kind="amount"))
    out += [
        _f("filed_place", "Filed in (place)", "Filed in", 0, 338, 607.0, max_w=62),
        _f("filed_dd", "Day", "Filed in", 0, 0, 607.5, 9.5, "r", "cells", kind="cells", cells=[422.0, 435.4, 448.7]),
        _f("filed_mm", "Month", "Filed in", 0, 0, 607.5, 9.5, "r", "cells", kind="cells", cells=[462.0, 475.4, 488.7]),
        _f("filed_yyyy", "Year", "Filed in", 0, 0, 607.5, 9.5, "r", "cells", kind="cells",
           cells=[500.8, 514.2, 527.5, 540.9, 554.3]),
    ]
    for table, (top, cols) in TABLES.items():
        group = {"b20": "Box 20 purchases", "b21": "Box 21 exports", "b22": "Box 22 local sales"}[table]
        for r in range(ROWS * pages):
            page, base = 1 + r // ROWS, top + ROW_H * (r % ROWS) + ROW_H - 4.6
            for col, label, x, w, align in cols:
                y, size = base, 9.5
                if table == "b20" and col == "sup":
                    y, size = top + ROW_H * (r % ROWS) + 6.0, 6
                elif table == "b20" and col == "tin":
                    y, size = top + ROW_H * (r % ROWS) + 12.6, 6
                out.append(_f(f"{table}_{r}_{col}", f"{label}, row {r + 1}", group, page, x, y, size, "r",
                              align, max_w=w, kind="amount" if "value" in col else "text"))
            if table == "b20":
                out.append(_f(f"b20_{r}_fa", f"Fixed asset, row {r + 1}", group, page, 57.5, base - 3, kind="circle"))
    return out


def keys(pages: int) -> set:
    return {f["key"] for f in layout(pages)}


# ---------------------------------------------------------------------------
# Values
# ---------------------------------------------------------------------------

def amount(n: float) -> str:
    return f"{round(n):,}" if n else "NIL"


def number(text: Any) -> Optional[float]:
    """'10,000', '10 000 ៛', 'NIL' or '' → a number; None when it isn't one."""
    s = str(text or "").strip().upper().replace(",", "").replace(" ", "").replace("៛", "").replace("KHR", "")
    if s in ("", "NIL", "-", "–"):
        return 0.0
    try:
        return float(s)
    except ValueError:
        return None


def _dmy(iso: Any) -> str:
    s = str(iso or "")
    if re.match(r"^\d{4}-\d{2}-\d{2}", s):
        y, m, d = s[:10].split("-")
        return f"{d}/{m}/{y}"
    return s


def _qty(q: Any) -> str:
    if isinstance(q, (int, float)):
        return f"{q:g}"
    return str(q or "")


def boxes_for(view: Dict[str, Any]) -> Dict[str, float]:
    """The boxes as they'd be filed: box 17 only when a refund may be asked (or was asked)."""
    filed = view.get("filed")
    if filed:
        return {k: float(v or 0) for k, v in filed["boxes"].items()}
    b = {k: float(v or 0) for k, v in view["boxes"].items()}
    credit = max(0.0, b["11"] - b["15"])
    refund = (view.get("refund") or {}).get("eligible", False)
    b["17"], b["18"] = (credit, 0.0) if refund else (0.0, credit)
    return b


def defaults(view: Dict[str, Any]) -> Dict[str, str]:
    period, company, ent = view["period"], view["company"], view.get("enterprise") or {}
    y, m = int(period[:4]), int(period[5:7])
    last = (date(y + (m == 12), m % 12 + 1, 1) - date.resolution).day
    b = boxes_for(view)
    v: Dict[str, str] = {
        "tin": company.get("tin") or "",
        "from_dd": "01", "from_mm": f"{m:02d}", "from_yyyy": str(y),
        "to_dd": f"{last:02d}", "to_mm": f"{m:02d}", "to_yyyy": str(y),
        "name": ent.get("name") or company.get("name") or "",
        "activity": ent.get("activity") or "",
        "house": ent.get("house") or "", "street": ent.get("street") or "", "group": "", "village": "",
        "sangkat": ent.get("sangkat") or "", "district": ent.get("district") or "",
        "municipality": ent.get("municipality") or "",
        "phone": ent.get("phone") or "", "email": ent.get("email") or "",
        "box_04": "NIL" if not view["lines"] and not view["sales"]["invoices"] else "",
        "filed_place": "", "filed_dd": "", "filed_mm": "", "filed_yyyy": "",
    }
    for box in AMOUNT_BOXES:
        v[f"box_{box}"] = amount(b.get(box, 0))

    filed = view.get("filed")
    if filed:
        claimed = [{"description": l["description"], "qty": l["qty"], "date": l["date"], "ref": l["ref"],
                    "supplier": l["supplier"], "tin": l["tin"], "net": l["net"], "fixedAsset": l["fixedAsset"]}
                   for l in filed["lines"]]
    else:
        claimed = [{"description": l["description"], "qty": l["qty"], "date": l["date"], "ref": l["ref"],
                    "supplier": l["supplier"]["officialName"] or l["supplier"]["name"], "tin": l["supplier"]["tin"],
                    "net": l["net"], "fixedAsset": l["fixedAsset"]}
                   for l in view["lines"] if l["counts"]]
    for r, l in enumerate(claimed):
        v.update({f"b20_{r}_no": str(r + 1), f"b20_{r}_desc": l["description"], f"b20_{r}_qty": _qty(l["qty"]),
                  f"b20_{r}_date": _dmy(l["date"]), f"b20_{r}_inv": l["ref"], f"b20_{r}_sup": l["supplier"],
                  f"b20_{r}_tin": l["tin"], f"b20_{r}_value": f"{round(l['net']):,}",
                  f"b20_{r}_fa": "1" if l["fixedAsset"] else ""})
    taxed = [d for d in view["sales"]["documents"] if not d.get("zeroRated")]
    for r, d in enumerate(taxed):
        first = (d.get("lines") or [{}])[0]
        v.update({f"b22_{r}_no": str(r + 1), f"b22_{r}_gdesc": first.get("description") or d.get("ref") or "",
                  f"b22_{r}_gqty": _qty(first.get("qty", "")), f"b22_{r}_gvalue": f"{round(d['net']):,}"})
    return v


def totals(fields: Dict[str, str]) -> Dict[str, float]:
    out = {}
    for table, col, _, _ in TOTALS:
        out[f"{table}_{col}"] = sum(number(v) or 0 for k, v in fields.items()
                                    if re.match(rf"^{table}_\d+_{col}$", k))
    return out


def merged(base: Dict[str, str], edits: Dict[str, str]) -> Dict[str, str]:
    return {**base, **edits}


# ---------------------------------------------------------------------------
# What to look at before filing
# ---------------------------------------------------------------------------

def check(fields: Dict[str, str], base: Dict[str, str], view: Dict[str, Any], edited: List[str]) -> List[Dict[str, str]]:
    out: List[Dict[str, str]] = []

    def warn(level, message, key=None):
        out.append({"level": level, "message": message, "field": key})

    n: Dict[str, float] = {}
    for box in AMOUNT_BOXES:
        value = number(fields.get(f"box_{box}"))
        if value is None:
            warn("error", f"Box {box} isn't an amount: “{fields.get(f'box_{box}')}”.", f"box_{box}")
            value = 0.0
        n[box] = value
    t = totals(fields)
    close = lambda a, b: abs(a - b) <= max(1.0, abs(b) * 0.005)

    if not fields.get("tin", "").strip():
        warn("error", "Box 01: the TIN is empty.", "tin")
    elif fields["tin"].strip() != (view["company"].get("tin") or ""):
        warn("warning", f"Box 01: the TIN isn't the one registered for this workspace ({view['company'].get('tin')}).",
             "tin")
    if not fields.get("name", "").strip():
        warn("error", "Box 03: the enterprise name is empty.", "name")

    if not close(n["11"], n["05"] + n["08"] + n["10"]):
        warn("error", f"Box 11 should be 05 + 08 + 10 = {amount(n['05'] + n['08'] + n['10'])}.", "box_11")
    for vat, value, label in (("08", "07", "local purchases"), ("10", "09", "imports"), ("15", "14", "sales")):
        if not close(n[vat], n[value] * 0.10):
            warn("warning", f"Box {vat} isn't 10% of box {value} ({label}): expected {amount(n[value] * 0.10)}.",
                 f"box_{vat}")
    if not close(n["16"], max(0.0, n["15"] - n["11"])):
        warn("error", f"Box 16 should be box 15 − box 11 when 15 is larger: {amount(max(0.0, n['15'] - n['11']))}.",
             "box_16")
    credit = max(0.0, n["11"] - n["15"])
    if not close(n["17"] + n["18"], credit):
        warn("error", f"Boxes 17 + 18 should equal box 11 − box 15: {amount(credit)}.", "box_18")
    if n["17"] > 0 and n["18"] > 0:
        warn("warning", "Both box 17 and box 18 have amounts: claim the credit one way.", "box_17")
    refund = view.get("refund") or {}
    filed = view.get("filed")
    if n["17"] > 0 and not refund.get("eligible") and not (filed and filed.get("choice") == REFUND):
        warn("error", f"Box 17 asks for a refund this month can't ask for. {refund.get('reason', '')}", "box_17")

    if not close(t["b20_value"], n["07"] + n["09"]):
        warn("warning", f"Box 20 lists {amount(t['b20_value'])}; boxes 07 + 09 say {amount(n['07'] + n['09'])}.",
             "box_07")
    if not close(t["b21_value"], n["13"]):
        warn("warning", f"Box 21 lists {amount(t['b21_value'])} of exports; box 13 says {amount(n['13'])}.", "box_13")
    if not close(t["b22_gvalue"] + t["b22_svalue"], n["14"]):
        warn("warning", f"Box 22 lists {amount(t['b22_gvalue'] + t['b22_svalue'])} of local sales; box 14 says "
                        f"{amount(n['14'])}.", "box_14")
    if n["13"] > 0:
        warn("info", "Exports in box 13 need their customs declarations in Box 21 (number and exit point).", "box_13")
    if fields.get("box_04", "").strip().upper() == "NIL" and any(n[b] for b in AMOUNT_BOXES):
        warn("warning", "Box 04 says NIL, but the return has amounts.", "box_04")

    for key in edited:
        if key.startswith("box_"):
            warn("info", f"Box {key[4:]} changed from {base.get(key) or 'empty'} (Komnottra's figure) to "
                         f"{fields.get(key) or 'empty'}.", key)
    bad = sorted({k for k, v in fields.items() if v and not _printable(v)})
    if bad:
        warn("warning", "Some text can't be printed in the PDF (Latin letters only, e.g. not Khmer): "
                        + ", ".join(bad[:5]) + ("…" if len(bad) > 5 else "") + ".", bad[0])
    return out


def _printable(text: str) -> bool:
    try:
        text.encode("cp1252")
        return True
    except UnicodeEncodeError:
        return False


# ---------------------------------------------------------------------------
# Edits, kept per month until the return is filed
# ---------------------------------------------------------------------------

def load_edits(db: Session, workspace_id: str, period: str) -> Dict[str, str]:
    row = db.query(VatFormEdit).filter(VatFormEdit.workspace_id == workspace_id, VatFormEdit.period == period).first()
    try:
        data = json.loads(row.fields) if row else {}
    except (TypeError, ValueError):
        data = {}
    return {str(k): str(v) for k, v in data.items()} if isinstance(data, dict) else {}


def save_edits(db: Session, ctx: WorkspaceContext, view: Dict[str, Any], fields: Dict[str, Any]) -> Dict[str, str]:
    """Keep only what differs from Komnottra's figures. An empty dict puts everything back."""
    if view.get("filed"):
        raise VatError("This month's return is filed. Withdraw it to change the form.", 409)
    base = defaults(view)
    clean: Dict[str, str] = {}
    for k, v in (fields or {}).items():
        if not isinstance(k, str) or not isinstance(v, (str, int, float)):
            raise VatError("Every form value must be text.")
        clean[k] = str(v).strip()[:MAX_VALUE]
    allowed = keys(min(MAX_ANNEX_PAGES, max(annex_pages(base), annex_pages(clean)) + 1))
    unknown = [k for k in clean if k not in allowed]
    if unknown:
        raise VatError(f"Not a field on the form: {unknown[0]}.")
    edits = {k: v for k, v in clean.items() if v != base.get(k, "")}
    row = (db.query(VatFormEdit)
           .filter(VatFormEdit.workspace_id == ctx.workspace.id, VatFormEdit.period == view["period"]).first())
    if not edits:
        if row is not None:
            db.delete(row)
    else:
        if row is None:
            row = VatFormEdit(workspace_id=ctx.workspace.id, period=view["period"])
            db.add(row)
        row.fields = json.dumps(edits)
        row.updated_by_id = ctx.user.id
        row.updated_at = datetime.utcnow()
    db.commit()
    return edits


def form_view(db: Session, workspace_id: str, view: Dict[str, Any]) -> Dict[str, Any]:
    base = defaults(view)
    edits = {} if view.get("filed") else load_edits(db, workspace_id, view["period"])
    fields = merged(base, edits)
    pages = annex_pages(fields)
    known = keys(pages)
    fields = {k: v for k, v in fields.items() if k in known}
    edited = sorted(k for k in edits if k in known)
    company = view["company"]
    return {
        "period": view["period"],
        "pages": 1 + pages,
        "pageImages": [PAGE_IMAGES[0]] + [PAGE_IMAGES[1]] * pages,
        "size": {"width": PAGE_W, "height": PAGE_H},
        "ink": INK,
        "layout": layout(pages),
        "fields": fields,
        "defaults": base,
        "edited": edited,
        "totals": totals(fields),
        "checks": check(fields, base, view, edited),
        "locked": bool(view.get("filed")),
        "choice": (view.get("filed") or {}).get("choice") or (REFUND if (view.get("refund") or {}).get("eligible")
                                                              else CARRY_FORWARD),
        "notes": notes(view["period"]),
        "filename": f"Form_VAT200_{company.get('tin') or 'TIN'}_{view['period']}.pdf",
    }


def notes(period: str, today: Optional[date] = None) -> Dict[str, List[str]]:
    today = today or today_kh()
    sandbox = "sbh-api" in (settings.CAMDX_BASE_URL or "")
    return {
        "page1": [f"Prepared with Komnottra from CamDX records on {today.strftime('%d/%m/%Y')}.",
                  ("CamDX sandbox: synthetic data. " if sandbox else "") + "Check every figure, then sign and seal."],
        "annex": ["Box 20 lists only purchases that passed every CamDX check and were approved; "
                  "each links to its receipt in Komnottra."],
    }


# ---------------------------------------------------------------------------
# The PDF
# ---------------------------------------------------------------------------

def _width(text: bytes, font: str, size: float) -> float:
    table = FONTS[font]
    return sum(table[b] for b in text) * size / 1000.0


def _encode(text: str) -> bytes:
    return text.encode("cp1252", errors="replace")


def _escape(raw: bytes) -> bytes:
    return raw.replace(b"\\", b"\\\\").replace(b"(", b"\\(").replace(b")", b"\\)")


def _text_op(raw: bytes, font: str, size: float, x: float, y: float) -> bytes:
    name = PDF_FONTS[font][0]
    return (f"BT /{name} {size:.2f} Tf {x:.2f} {PAGE_H - y:.2f} Td (".encode() + _escape(raw) + b") Tj ET\n")


def _place(field: Dict[str, Any], value: str) -> bytes:
    if not value:
        return b""
    if field["kind"] == "circle":
        if value != "1":
            return b""
        cx, cy, r = field["x"], PAGE_H - field["y"], 6.0
        k = 0.5523 * r
        return (f"{cx + r:.2f} {cy:.2f} m "
                f"{cx + r:.2f} {cy + k:.2f} {cx + k:.2f} {cy + r:.2f} {cx:.2f} {cy + r:.2f} c "
                f"{cx - k:.2f} {cy + r:.2f} {cx - r:.2f} {cy + k:.2f} {cx - r:.2f} {cy:.2f} c "
                f"{cx - r:.2f} {cy - k:.2f} {cx - k:.2f} {cy - r:.2f} {cx:.2f} {cy - r:.2f} c "
                f"{cx + k:.2f} {cy - r:.2f} {cx + r:.2f} {cy - k:.2f} {cx + r:.2f} {cy:.2f} c S\n").encode()
    font, size = field["font"], float(field["size"])
    if field["kind"] == "cells":
        out = b""
        cells = field["cells"]
        for i, ch in enumerate(value[:len(cells) - 1]):
            raw = _encode(ch)
            mid = (cells[i] + cells[i + 1]) / 2
            out += _text_op(raw, font, size, mid - _width(raw, font, size) / 2, field["y"])
        return out
    raw = _encode(value)
    if field.get("maxW"):
        while size > 4.5 and _width(raw, font, size) > field["maxW"]:
            size -= 0.25
    w = _width(raw, font, size)
    x = field["x"] - w if field["align"] == "right" else field["x"] - w / 2 if field["align"] == "center" else field["x"]
    return _text_op(raw, font, size, x, field["y"])


def _jpeg_size(data: bytes) -> Tuple[int, int]:
    i = 2
    while i < len(data):
        if data[i] != 0xFF:
            i += 1
            continue
        marker = data[i + 1]
        if marker in (0xC0, 0xC1, 0xC2):
            h = int.from_bytes(data[i + 5:i + 7], "big")
            w = int.from_bytes(data[i + 7:i + 9], "big")
            return w, h
        i += 2 + int.from_bytes(data[i + 2:i + 4], "big")
    raise ValueError("Not a JPEG")


def build_pdf(form: Dict[str, Any]) -> bytes:
    """The filled form: page 1 and one annex page per ten rows, as a PDF."""
    fields, pages = form["fields"], form["pages"]
    by_page: Dict[int, List[Dict[str, Any]]] = {}
    for f in form["layout"]:
        by_page.setdefault(f["page"], []).append(f)
    t = form["totals"]
    images = [(ASSETS / "page-1.jpg").read_bytes(), (ASSETS / "page-2.jpg").read_bytes()]

    streams: List[bytes] = []
    for p in range(pages):
        ink = INK.lstrip("#")
        rgb = " ".join(f"{int(ink[i:i + 2], 16) / 255:.3f}" for i in (0, 2, 4))
        body = [f"q {PAGE_W:.0f} 0 0 {PAGE_H:.0f} 0 0 cm /Im{0 if p == 0 else 1} Do Q\n".encode(),
                f"{rgb} rg {rgb} RG 0.8 w\n".encode()]
        for f in by_page.get(p, []):
            body.append(_place(f, fields.get(f["key"], "")))
        if p == 0:
            for i, line in enumerate(form["notes"]["page1"]):
                raw = _encode(line)
                body.append(_text_op(raw, "i", 6.5, 566 - _width(raw, "i", 6.5), 773.5 + 7.5 * i))
        else:
            if p == pages - 1:
                for table, col, x, y in TOTALS:
                    raw = _encode(amount(t.get(f"{table}_{col}", 0)))
                    body.append(_text_op(raw, "b", 10, x - _width(raw, "b", 10), y))
            if pages > 2:
                body.append(_text_op(_encode(f"Annex sheet {p} of {pages - 1}"), "i", 7.5, 470, 48))
            body.append(_text_op(_encode(form["notes"]["annex"][0]), "i", 7, 56, 786))
        streams.append(zlib.compress(b"".join(body)))

    objects: List[bytes] = []

    def add(obj: bytes) -> int:
        objects.append(obj)
        return len(objects)

    catalog = add(b"")                       # filled in below
    pages_obj = add(b"")
    fonts = {}
    for key, (name, base) in PDF_FONTS.items():
        fonts[name] = add(f"<< /Type /Font /Subtype /Type1 /BaseFont /{base} /Encoding /WinAnsiEncoding >>".encode())
    image_ids = []
    for data in images:
        w, h = _jpeg_size(data)
        image_ids.append(add(f"<< /Type /XObject /Subtype /Image /Width {w} /Height {h} /ColorSpace /DeviceRGB "
                             f"/BitsPerComponent 8 /Filter /DCTDecode /Length {len(data)} >>\nstream\n".encode()
                             + data + b"\nendstream"))
    font_res = " ".join(f"/{n} {i} 0 R" for n, i in fonts.items())
    page_ids = []
    for p, stream in enumerate(streams):
        content = add(f"<< /Length {len(stream)} /Filter /FlateDecode >>\nstream\n".encode() + stream + b"\nendstream")
        page_ids.append(add(
            f"<< /Type /Page /Parent {pages_obj} 0 R /MediaBox [0 0 {PAGE_W:.0f} {PAGE_H:.0f}] "
            f"/Resources << /Font << {font_res} >> /XObject << /Im0 {image_ids[0]} 0 R /Im1 {image_ids[1]} 0 R >> >> "
            f"/Contents {content} 0 R >>".encode()))
    objects[catalog - 1] = f"<< /Type /Catalog /Pages {pages_obj} 0 R >>".encode()
    objects[pages_obj - 1] = (f"<< /Type /Pages /Kids [{' '.join(f'{i} 0 R' for i in page_ids)}] "
                              f"/Count {len(page_ids)} >>").encode()
    info = add(f"<< /Title (Form VAT 200 {form['period']}) /Producer (Komnottra) >>".encode())

    out = bytearray(b"%PDF-1.4\n%\xe2\xe3\xcf\xd3\n")
    offsets = []
    for i, obj in enumerate(objects, 1):
        offsets.append(len(out))
        out += f"{i} 0 obj\n".encode() + obj + b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n0000000000 65535 f \n".encode()
    for off in offsets:
        out += f"{off:010d} 00000 n \n".encode()
    out += (f"trailer\n<< /Size {len(objects) + 1} /Root {catalog} 0 R /Info {info} 0 R >>\n"
            f"startxref\n{xref}\n%%EOF\n").encode()
    return bytes(out)
