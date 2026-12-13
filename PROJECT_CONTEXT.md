# Komnottra: project context

Komnottra (កំណត់ត្រា, "record") is a web app for small and medium Cambodian businesses. It is a **CamDX hackathon 2026** project. The theme: **using government data shared through CamDX to make a public service better.**

**What it does now:** it prepares a business's **monthly VAT return and VAT refund claim** for the General Department of Taxation (GDT).
1. Staff scan purchase receipts.
2. Komnottra checks every purchase against the government's own records through CamDX.
3. It fills in GDT's **Form VAT 200**.
4. It tells the owner whether they may ask for a refund this month or must carry the credit forward.
5. GDT receives a claim that has already been checked, with evidence, so its officers do less manual desk review.

## How we got here (the pivot)

- **Original idea:** a receipt and expense ledger. Scan receipts with OCR (Google Gemini), check the seller's TIN, and keep books in USD and KHR.
- **Second version:** added CamDX features: books from GDT e-invoices, a fair-price check and a "credit passport".
- **Mentor feedback:** that overlapped with Cambodia's **national e-invoicing system (CamInvoice)**.
- **Current focus (branch `feat/vat-refund`):** we removed the e-invoice, fair-price and credit-passport features and refocused on **VAT refunds with CamDX as the theme**. CamInvoice records invoices. Komnottra does the next job: it turns a business's purchases into a correct return and a refund claim GDT can trust.

## Who it's for

| | What they get |
|---|---|
| **Business owner** | Knows which purchases are claimable and why the others aren't. Files on time. Knows when a refund may be asked. Gets a ready Form VAT 200 PDF and a refund pack. |
| **Staff** | Scan receipts from a phone. They see only their own drafts. |
| **GDT (the public service)** | Each claim arrives pre-checked: the five checks a desk review does by hand, with CamDX request IDs so an officer can re-run any check. Fewer bad claims, and refunds can be decided faster. |

## The user flow

1. **Scan:** a staff member photographs a receipt. Gemini reads it and returns the seller name, seller TIN, invoice number, date, currency, amounts (excluding VAT, VAT, total), line items, the document type (`tax_invoice` / `commercial_invoice` / `receipt`) and whether it is a fixed asset.
2. **Approve:** the owner (or an approver) approves it. Only approved expense receipts count.
3. **Check:** on the **VAT page** (`/vat`, owner-only), each purchase line of the chosen month is checked through CamDX and gets a status: **ok** (claimable), **fix** (held back until fixed) or **no** (not creditable; its value goes in box 06).
4. **Return:** boxes 05 to 18 of Form VAT 200 are worked out. The refund rule decides between **box 17 (refund)** and **box 18 (carry forward)**.
5. **Form:** a preview of Form VAT 200 drawn on GDT's own template. The owner can edit any field, sees warnings for anything that doesn't add up, and downloads the PDF to sign and stamp.
6. **File:** "File return" or "Ask for a refund" (refund only when allowed). **Filing is simulated**: nothing is sent to GDT. A filed return can be withdrawn.
7. **Refund pack:** an Excel workbook with the cover letter, the GDT pre-review, the Box 20 list, a checklist and the evidence.

## The nine checks per purchase line

| # | Check | Source (CamDX) | Result if it fails |
|---|---|---|---|
| 1 | Seller TIN is registered and active | MEF tax registrations | No TIN or an inactive TIN: **no**. TIN not found: **fix**. |
| 2 | Shop name matches the registered name | MOC organizations | **fix** |
| 3 | A verified tax invoice exists in GDT's e-invoice records | MEF commercial documents | Not found, not an INVOICE, or unverified: **fix**. Void or rejected: **no**. |
| 4 | Net amount, VAT and total match GDT's invoice (±0.5%) | MEF commercial documents | **fix** |
| 5 | The supplier declared the sale in its own sales return | MEF tax submissions (direction SALE) | **fix** (in real life only GDT can run this check) |
| 6 | The supplier has a valid business patent on the invoice date | MEF patents | **fix** |
| 7 | It's a tax invoice with VAT | Komnottra | No VAT, or a simple receipt not in GDT's records: **no** |
| 8 | Claimed only once (same TIN and invoice number) | Komnottra | **no** |
| 9 | GDT's invoice date is in this return's month | Komnottra | **fix** |

The **pre-review for GDT** covers checks 1, 3, 4, 5 and 6 (`tin`, `invoice`, `amounts`, `declared`, `patent`), with the CamDX request IDs. When CamDX answers from cache, it uses the latest logged requests instead.

## Refund rules (Cambodian law, built in)

Sources: **Prakas 576** (19 June 2018) and **Instruction 018** (8 August 2023).

- **Credit:** when input VAT (box 11) is more than output VAT (box 15), the difference is a credit.
- **Exporters and QIPs** (qualified investment projects) may ask for a refund in **any month** with a credit. A workspace sets this as its "refund basis" (`EXPORTER` / `QIP` / none). Any month with exports (box 13 > 0) also counts.
- **Everyone else** may ask only after **more than three consecutive months** of credit, so from month 4. Until then the credit goes to **box 18** and into next month's **box 05**. Months are counted only from returns filed in Komnottra.
- **Ask within a year** of when you're allowed; asking 3 to 6 months in is preferred. Credits older than **three years** aren't refunded.
- **Due date:** the **25th** of the next month on E-Filing, the **20th** on paper.
- **GDT's decision:** a target of **40 working days** once the claim is complete; faster with a Gold compliance certificate.
- **Form VAT 200 is the monthly return, not a refund form.** A refund is a separate application with supporting documents, so Komnottra produces the pack too.

## Form VAT 200 boxes (what fills what)

| Box | Meaning | Filled from |
|---|---|---|
| 01 | TIN | The workspace's TIN, found in MEF tax registrations |
| 02 | Period | The return's month |
| 03 | Name, activity, address, phone, email | MOC company record. Sangkat, district and municipality come from MOP geo-areas (walking up the parent chain). |
| 04 | NIL return marker | Left for the owner |
| 05 | Credit from last month | Last month's box 18 |
| 06 | Non-creditable purchases | Lines with status **no** |
| 07 / 08 | Local purchases / VAT at 10% | Approved lines with status **ok** |
| 09 / 10 | Imports / VAT | Customs declarations (not on CamDX: entered by hand) |
| 11 | Total input tax | 05 + 08 + 10 |
| 12 | Non-taxable local sales | The business's own sales, from CamDX documents where it is the supplier |
| 13 | Exports (0%) | Customs (not on CamDX) |
| 14 / 15 | Taxable sales / VAT at 10% | The business's own sales |
| 16 | VAT to pay | 15 − 11 when positive |
| 17 | Refund | 11 − 15, **only when a refund is allowed** |
| 18 | Credit carried forward | 11 − 15 otherwise |
| 20 | Purchases claimed | One row per claimed line. **Fixed assets have their row number circled**, as GDT's form asks. |
| 21 / 22 | Exports / local taxable sales lists | Customs / own sales |

The form checks itself before filing:
- 11 = 05 + 08 + 10.
- The VAT boxes are 10% of their value boxes.
- 16, 17 and 18 are consistent with 11 and 15, and 17 and 18 are never both filled.
- No refund when the rule doesn't allow one.
- The Box 20, 21 and 22 totals match boxes 07 + 09, 13 and 14.
- The TIN is the registered one.
- Box 04 isn't marked NIL when there are amounts.
- All text can be printed by the PDF fonts. Khmer can't: the PDF uses Times, matching the template.

## CamDX

CamDX is Cambodia's government data exchange. The sandbox is at `sbh-api.tsc.gov.kh`. It is **read-only and holds synthetic data**.

Routes used, business records only:

| Route | Ministry | Used for |
|---|---|---|
| `/mef/open-api/v1/tax-registrations` | MEF / GDT | TIN, active status, and the organization ID |
| `/moc/open-api/v1/organizations` | MOC | Legal name, activity, address, phone (box 03; check 2) |
| `/mef/open-api/v1/commercial-documents` | MEF / GDT | E-invoices bought (`buyer_id`) and sold (`supplier_id`) |
| `/mef/open-api/v1/tax-submissions` | MEF / GDT | Suppliers' sales returns (check 5) |
| `/mef/open-api/v1/patents` | MEF / GDT | Business patents (check 6) |
| `/mop/open-api/v1/geo-areas` | MOP | Sangkat, district and province names |

Rules we follow:
- **No personal records.** We never use the people, identity or household routes, or company owners' details.
- The CamDX key is kept only in the server's environment, never in code or in the browser.
- Every call is logged in `exchange_log` with its route, CamDX request ID and result, but **never the data itself**.
- `CamdxClient.list_all` caches answers.

## Tech stack and structure

- **Frontend:** Next.js 16 (App Router; this version has breaking changes, see `frontend/AGENTS.md`), React Query, CSS modules and lucide icons. The app's own API routes act as a server-side proxy (a backend-for-frontend), so the browser never calls FastAPI or CamDX directly.
- **Backend:** FastAPI, SQLAlchemy, Alembic migrations, Postgres 16 and Redis. Docker Compose runs the database and Redis.
- **OCR:** Google Gemini (`backend/app/services/gemini_ocr.py`).
- **PDF:** written by hand with no PDF library. GDT's template pages are embedded as JPEG images, and text is placed on top in Times-Roman, Times-Bold and Times-Italic in purple `#7030a0`, matching the template.
- **Excel:** the refund pack, made with openpyxl.

```
backend/app/
  routers/camdx.py          VAT endpoints (below)
  routers/receipts.py       scanning, drafts, approval
  services/camdx_client.py  CamDX HTTP client (cache, request IDs)
  services/camdx_records.py route constants, own company, organisations, areas, logging
  services/vat_refund.py    the nine checks, boxes, refund rule, pre-review, file/withdraw
  services/vat_form.py      Form VAT 200 layout, field defaults, edits, checks, PDF writer
  services/pdf_fonts.py     Times font width tables
  services/vat_pack.py      Excel refund pack
  assets/vat200/            the GDT template pages (JPEG)
  models/entities.py        tables (below)
frontend/src/
  app/(dashboard)/vat       VAT page
  app/api/camdx/...         proxy to the backend
  components/camdx/VatTab.tsx       lines, checks, boxes, refund rule, pre-review
  components/camdx/FormPreview.tsx  Form VAT 200 preview and editor
  hooks/useCamdxData.ts     React Query hooks
```

**API (`/api/camdx`)**
- `GET /vat?period=YYYY-MM`: the month view (lines, checks, boxes, refund eligibility, pre-review, reminders).
- `POST /vat/{period}/file` (`choice` REFUND or CARRY_FORWARD) and `POST /vat/{period}/withdraw`.
- `POST /vat/basis`: set the refund basis (EXPORTER, QIP or none).
- `POST /vat/lines/{receipt_id}`: mark a line as a fixed asset.
- `GET /vat/{period}/form`, `POST /vat/{period}/form` (save edits) and `GET /vat/{period}/form/pdf`.
- `GET /vat/{period}/pack`: the Excel refund pack.

**Main tables:**
- `users`, `workspaces` (includes `vat_refund_basis`), `workspace_members`.
- `receipts` and `receipt_photos`.
- `vat_returns`: filed returns with their box figures.
- `vat_form_edits`: the owner's changes to the form, stored as differences only.
- `exchange_log`: the CamDX audit log.
- `fx_rates`: NBC USD/KHR rates.

**Tests:** about 241 backend tests pass. The VAT-specific ones are in `tests/test_vat_refund.py` and `tests/test_vat_form.py`.

## Demo data (CamDX sandbox, synthetic)

- **Demo company:** "Samdech Sothearos handicraft workshop", **TIN-0001** / ORGANIZATION-0014, No. 140 Preah Norodom Blvd, Tonle Basak, Chamkar Mon, Phnom Penh.
- **Demo month:** **November 2026.** Six purchases:
  - **DOC-0061:** Boeng Keng Kang mini mart (TIN-0025), 4 household goods, 15/11/2026, 100,000 ៛ + VAT 10,000 ៛. **Claimable**: the only verified sandbox invoice with VAT for this buyer.
  - **INV-2026-0451** and **DOC-0139** (Tuol Tumpung guesthouse, TIN-0002): **to fix**. One isn't in GDT's records; the other is a payment receipt, not the invoice.
  - **DOC-0114, DOC-0126, DOC-0138:** no VAT, so **not creditable** (box 06).
- **Result:**
  - Boxes: 06 = 12,400; 07 = 100,000; 08 = 10,000; 11 = 10,000; 12 = 19,400; **18 = 10,000** (carried forward); 17 = NIL.
  - It's the company's first month of credit and it doesn't export, so **no refund yet**. A refund can be asked from the **February 2027** return.
- All 25 sandbox TINs (TIN-0001 to TIN-0025) are active.

## What's real and what's simulated

- **Real:** the CamDX sandbox calls, the checks, the box arithmetic, the refund rules and due dates, and the PDF on GDT's template.
- **Simulated:**
  - Filing with GDT and GDT's decision.
  - The sandbox data itself, which is synthetic.
  - Reading another company's sales return (check 5), which only GDT can do in production.
- **Not on CamDX:** customs declarations (imports and exports, boxes 09, 10, 13 and 21), so they're entered by hand.

## The pitch in one line

> Komnottra doesn't send GDT more data. It sends GDT's own data back, matched to a business's receipts, so a VAT refund can be decided on evidence instead of paperwork.
