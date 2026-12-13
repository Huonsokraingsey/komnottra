# Komnottra: VAT Refund Preparation (Implementation Notes)

CamDX Hackathon 2026. Summary of what we agreed for the VAT refund feature.
Status: planning draft. Items marked **[confirm]** must be checked with the mentor before building or pitching.

---

## 1. Problem (from GDT itself)

Source: Lamy Mong (GDT), *Session on VAT Issues: The Case of GDT, Cambodia*, IMF–Japan High-Level Tax Conference, Tokyo, 25 Sept 2025, slide 11.

GDT's listed issues with VAT refunds:

| # | GDT issue | Komnottra fit |
|---|---|---|
| 1 | Data entry in e-Filing (purchase and sale invoices) not fully accurate | ✅ Strong (purchases) |
| 2 | Required documents (tax invoices, customs declarations, contracts) incomplete | ✅ Strong |
| 3 | Rules for using invoices not applied correctly | ✅ Good |
| 4 | Company information and KHR bank account not updated | 🟡 Partial (company info yes; bank = checklist only) |
| 5 | Company has tax debt or was reassessed | ❌ Out of scope (GDT internal) |
| 6 | Many years of accumulated VAT credit, many transactions | ✅ Good (monthly tracking + reminders) |
| 7 | No automatic cross-check function for tax invoices | ✅ Enabler (structured data keyed by seller TIN + invoice no.) |
| 8 | Checking in the E-VAT refund system is one-by-one per transaction | ✅ Strong (lines arrive pre-checked) |

**Problem statement**
> VAT refund claims are slow because the data reaching GDT is incomplete and inaccurate: invoices are typed in by hand, supporting documents go missing, invoice rules aren't followed, and GDT has no automatic cross-check, so tax invoices are checked one transaction at a time. Refunds take long, which ties up businesses' cash.

**Value proposition**
> Komnottra turns receipts and government data into refund-ready records, so businesses submit complete VAT refund claims and GDT spends less time checking them by hand.

**Disclaimer (keep on the slide)**
> Komnottra identifies potential VAT credits and prepares supporting records; GDT remains responsible for eligibility and approval.

---

## 2. What already exists (positioning)

| Existing tool | What it covers | Gap Komnottra fills |
|---|---|---|
| GDT Tax Pre-filing App | Businesses type daily purchases/sales; app calculates tax | Still manual typing |
| CamInvoice (e-invoice.gov.kh) | Validates e-invoices when issued | Paper receipts and suppliers not on CamInvoice |
| GDT Lucky Draw App | Consumers upload invoice photos | Not a refund tool |
| Odoo add-ons (private) | CamInvoice import, VAT return export | Only for Odoo users; no AI for paper/Khmer receipts |

**Position:** Komnottra complements GDT's systems. It fixes data quality **before** it reaches GDT, and feeds E-Filing, the refund cross-check and CamInvoice data rather than replacing them.

---

## 3. Who uses it

- Refunds arise when **input VAT > output VAT** for the month.
- Typical claimants: **exporters** (0% sales), businesses making **large investments**, **new businesses**.
- Usually VAT-registered **medium and large taxpayers**, not small family shops. → Market slide must be updated. **[confirm with mentor]**

---

## 4. End-to-end flow

```
Purchase receipt (paper/photo)
   │  AI extraction (existing feature)
   ▼
One record per invoice  ── seller TIN · invoice no. · date · net · VAT · image
   │  VAT checks via CamDX (MEF · MOC · VERIFY)
   ▼
Status per line: ✅ claimable / ⚠️ fix / ❌ not claimable
   │  owner approves
   ▼
Monthly VAT book  ── input VAT (✅ lines) − output VAT (SALE submissions) = credit
   │
   ▼
VAT return (Form VAT 200) boxes + Box 20 annex
   │  if box 11 > box 15 → owner chooses Refund (17) or Carry forward (18)
   ▼
Refund pack (lines + documents + cover letter)  →  GDT (simulated)
   │
   ▼
Per-line result written back to each record + status tracking
```

**Key idea:** the *line record* links extraction and VAT refund. Nothing is typed twice.

**Scanning is purchase-only.** Sales (output VAT) come from the sandbox's SALE tax submissions, or one typed monthly number. Exports come from uploaded customs declarations.

---

## 5. Data to capture per purchase line (extraction)

- Supplier name + **TIN**
- **Invoice no.** (or customs declaration no. for imports)
- **Date** of purchase
- Description, quantity
- **Value excl. VAT**, **VAT amount**, VAT rate
- Currency + exchange rate (USD → KHR) **[confirm which rate GDT requires]**
- **Document type**: tax invoice vs commercial invoice / simple receipt (usually only tax invoices are creditable) **[confirm]**
- Fixed-asset flag (AI suggests, owner confirms)
- Receipt image (supporting document)

---

## 6. CamDX sandbox data (https://sbh-api.tsc.gov.kh/docs)

> ⚠️ The sandbox API is **read-only (GET only)**. All lookups and checks can be real; **submission must be simulated** inside Komnottra. All data is synthetic.

### Core (must have)

| Dataset | Path (prefix) | Fields used | Use |
|---|---|---|---|
| Tax registrations (MEF) | `/mef/open-api/v1/tax-registrations` | `tin`, `organization_id`, `status` (ACTIVE/INACTIVE/UNKNOWN) | TIN → supplier org; flag inactive TIN |
| Commercial documents (MEF) | `/mef/open-api/v1/commercial-documents` | `document_ref`, `supplier_id`, `buyer_id`, `issued_on`, `currency`, `net_amount`, `tax_amount`, `status` (DRAFT/VERIFIED/REJECTED/VOID) | Find the official invoice; compare amounts/VAT; reject VOID/REJECTED |
| Tax submissions (MEF) | `/mef/open-api/v1/tax-submissions` | `organization_id`, `document_ids`, `period` (YYYY-MM), `direction` (PURCHASE/SALE), `status` | Supplier-declared cross-check; monthly input/output VAT |

### Nice to add

| Dataset | Fields used | Use |
|---|---|---|
| Organizations (MOC) | `legal_name`, `company_registration_number`, `company_address`, `company_telephone_number`, `company_email`, `status`, `main_business_activity` | Official supplier details; check own company info is current (issue #4) |
| Patents (MEF) | `tin`, `patent_year`, `valid_until`, `status` (ACTIVE/EXPIRED/REVOKED) | Flag expired/revoked supplier patents |

### Bonus

| Dataset | Use |
|---|---|
| Signature checks (VERIFY): `document_ref`, `issuer_id`, `result` | Confirm e-invoice integrity (issue #3) |
| Geo areas (MOP) | Region code → readable province/district |
| Event notifications | Re-check saved suppliers when a registration changes |

### API notes
- `tax-registrations` filters only by `organization_id`, `status` (**no TIN filter**). Load once, index by TIN in the backend.
- `patents`: **no TIN filter**. Filter by `tax_registration_id`, or index locally.
- `tax-submissions` filters: `organization_id`, `document_ids`, `period` (incl. ranges), `direction`, `status`.
- `commercial-documents` filters: `document_type`, `supplier_id`, `buyer_id`, `status`, `total_amount` range, `issuer_id`.
- VAT is **per document** (`tax_amount`), not per line item. Match VAT per invoice.

### Not in the sandbox → simulate or upload

| Needed | Approach |
|---|---|
| Refund submission + status | Simulated in Komnottra |
| Bank account | Company profile field + checklist reminder |
| Customs declarations, contracts | Upload as attachments; AI reads customs declarations |
| Registry error reporting | Simulated (API is read-only) |

---

## 7. VAT checks per line

| # | Check | Source | Result |
|---|---|---|---|
| 1 | Supplier TIN active? | `tax-registrations` | ✅ / ❌ inactive |
| 2 | Supplier is a registered company? Official name? | MOC `organizations` | Fill/replace name; ⚠️ mismatch |
| 3 | Invoice exists and is valid? | `commercial-documents` (supplier_id = supplier, buyer_id = us, document_ref = invoice no.) | ✅ VERIFIED / ❌ VOID/REJECTED / ⚠️ not found |
| 4 | Amount and VAT match? | `net_amount`, `tax_amount` | ✅ / ⚠️ mismatch |
| 5 | **Supplier declared this sale?** | Supplier's SALE `tax-submissions` for the period contains the document id | ✅ declared / ⚠️ at risk |
| 6 | Supplier patent valid? | `patents` | ✅ / ⚠️ expired |
| 7 | Required fields present, valid tax invoice? | Komnottra rules | ✅ / ⚠️ missing / ❌ not creditable |
| 8 | Duplicate? | seller TIN + invoice no. unique | ❌ duplicate |
| 9 | Date inside the return month? | Box 02 period | ⚠️ move to correct month |

**Status rules**
- ✅ all checks pass + owner approved → counted in Box 20, boxes 07/08.
- ⚠️ fix needed → held; staff fix in the review screen; checks rerun.
- ❌ not creditable → excluded; value moves to **box 06**.

**Why a TIN check alone is not enough:** it only proves the supplier exists. Refunds are allowed only for input VAT that can be verified against **suppliers' declarations** (checks 3–5).

**Production note:** check 5 uses other companies' returns. In real life only GDT can run it. In the demo we run it on synthetic sandbox data and say: *"In production, GDT runs this step."*

---

## 8. Form VAT 200 mapping (monthly VAT return)

> The uploaded form appears to be the **older paper version**. Since 2020 businesses file via **E-Filing** with a newer monthly return using the same logic. **[confirm which version to show]**

### Page 1

| Box | Meaning | Komnottra source |
|---|---|---|
| 01 | TIN | Company profile (MEF) |
| 02 | Period | Selected month |
| 03 | Name, activity, address, phone, email | MOC organization data |
| 04 | "NIL" if no purchases and no sales | Auto |
| 05 | Credit from previous month | Previous month's box 18 |
| 06 | Non-taxable / non-creditable purchases | ❌ lines |
| 07 / 08 | Local purchases 10%: value / VAT | Sum of ✅ lines |
| 09 / 10 | Imports 10%: value / VAT | Customs declarations (upload) |
| 11 | Total input VAT = 05 + 08 + 10 | Calculated |
| 12 | Non-taxable sales | SALE submissions |
| 13 | Exports (0%) | Customs declarations (upload) |
| 14 / 15 | Local sales 10%: value / VAT | SALE `tax-submissions` → `commercial-documents` |
| 16 | Pay difference (if 15 > 11) | Calculated |
| 17 | **Refund** (if 11 > 15) | Owner's choice |
| 18 | Credit carried forward (if 11 > 15) | Owner's choice → next month's box 05 |

Due date on this form: **20th of the following month** (E-Filing deadline may differ **[confirm]**).

### Page 2 annexes

**Box 20: purchases claimed for credit (core output)**

| Column | Source | Check |
|---|---|---|
| No. | Auto | – |
| Description | AI extraction | Owner edit |
| Quantity | AI extraction | qty × unit price = line total |
| Date of purchase | AI extraction | Inside return month |
| Invoice / customs declaration no. | AI extraction | Unique; exists in `commercial-documents` |
| Supplier | AI (name + TIN) | TIN ACTIVE; official MOC name |
| Value excl. VAT | AI extraction | Matches `net_amount`; FX → KHR |
| Fixed asset (circle) | AI suggests | Owner confirms |
| Total | Sum | = box 07 + box 09 |

VAT of the same lines → box 08. Every line links to its receipt image.

**Box 21: exports at 0%.** Customs declaration no., date of export, exit point, export value.
→ AI reads uploaded customs declarations; verification **simulated** (no customs data in sandbox). Roadmap: connect GDCE via CamDX. Important because exporters are the main refund claimants.

**Box 22: local sales at 10%.** Goods (description, qty, value) / services (description, invoice from–to no., value).
→ From the sandbox SALE submissions + commercial documents (no scanning). Later: e-invoice feature / CamInvoice.

### Example (illustrative data)

| No. | Description | Qty | Date | Invoice no. | Supplier | Value excl. VAT (KHR) |
|---|---|---|---|---|---|---|
| 1 | Packaging boxes | 500 | 03/11/2026 | INV-2026-0451 | Golden Lotus Trading Co., Ltd. | 2,000,000 |
| 2 | Office printer (fixed asset) | 1 | 12/11/2026 | TI-00872 | Angkor Office Supply | 1,600,000 |
| 3 | Ink cartridges | 10 | 20/11/2026 | TI-00911 | Angkor Office Supply | 400,000 |
| | **Total → box 07** | | | | | **4,000,000** |

VAT 400,000 → box 08. If sales VAT (box 15) is lower than box 11, the difference is a credit → box 17 or 18.

---

## 9. Timing and reminders

From law-firm summaries of Prakas 576 (2018) and the 2023 instruction **[confirm against official texts]**:
- Credit calculated monthly; can be carried forward.
- Refund request preferably within **3 or 6 months**, **no later than 1 year**.
- If credit is carried forward **> 1 year** without a request, Prakas 576 timelines no longer apply.
- Processing time if done correctly: about **40 working days**.
- Refund request = tick box 17 + cover letter + supporting documents.

**Komnottra reminders**
- Monthly: show current credit.
- 3 and 6 months: "Prepare your refund pack."
- Near 12 months: urgent warning.
- After submission: 40-working-day countdown (simulated).

---

## 10. Refund pack contents

- Refund summary (period, credit amount, box 11/15/17 values)
- Box 20 list (✅ lines only) with receipt images
- Cross-check result per line
- Customs declarations (exports/imports), contracts
- Company info check (MOC) + bank account confirmation (checklist)
- Cover letter (template)
- Owner's approval and signature

---

## 11. App changes

- **Receipt review screen:** VAT status badge per line (✅/⚠️/❌) with the reason; fix and re-check.
- **New VAT tab:** monthly VAT book, credit history, deadline reminders, **Prepare refund pack** button.
- **Export:** Box 20 list / E-Filing-ready file.
- **Owner approval** stays as today; only approved lines count.

---

## 12. Build priority

| Priority | Item |
|---|---|
| **Must** | Per-line checks with the 3 core datasets (tax registrations, commercial documents, tax submissions) shown as ✅/⚠️/❌ |
| **Must** | Monthly VAT book (input from ✅ lines, output from SALE submissions) + VAT 200 boxes |
| **Must** | Box 20 generation + refund pack + simulated submission with per-line results |
| Should | MOC organization fill/check, patents, deadline reminders, company/bank checklist |
| Nice | Signature checks, events, geo areas, customs declaration extraction (box 21), status timeline |

**Before the demo:** in the sandbox, find
1. a company whose PURCHASE VAT > SALE VAT (shows a real credit), and
2. one invoice missing from its supplier's SALE submission (shows a ⚠️ line).

---

## 13. Demo script (~40 s)

1. Scan 3 purchase receipts → AI extracts lines.
2. Checks run → 2 ✅, 1 ⚠️ ("supplier did not declare this sale" or "TIN inactive"); the ⚠️ line is held, protecting the claim.
3. VAT tab → monthly credit shown → Box 20 filled automatically.
4. **Prepare refund pack** → submit (*simulated*) → GDT result per line.

---

## 14. Pitch lines

- "GDT told the IMF that invoice data in e-Filing isn't accurate and that refund claims are checked one transaction at a time. Komnottra fixes the data at the source."
- "Extraction is how the data gets in; VAT refund is why it matters."
- "A TIN check only tells you the supplier exists. Komnottra also checks that the invoice is real and that the supplier declared it."
- "Box 20 is where VAT claims go wrong. In Komnottra, every line comes from the receipt itself, is checked against MEF and MOC, and is linked to its image."
- If asked about CamInvoice: "CamInvoice fixes e-invoices going forward. Komnottra handles paper receipts, suppliers outside CamInvoice, and the supporting documents a refund needs."

**Don't overclaim:** say "faster and easier to check", not "solves refund delays" (part of the delay is at the National Treasury), and not "guaranteed refunds".

---

## 15. Open questions for the mentor

1. OK to shift the target customer to VAT-registered / exporting businesses?
2. OK to simulate the GDT refund cross-check and submission (sandbox is read-only)?
3. Which sandbox data to use for VAT amounts (`commercial-documents.tax_amount` vs submissions)?
4. Which VAT return version to show (paper VAT 200 vs current E-Filing form) and the exact E-Filing purchase-list columns?
5. Exchange-rate rule for USD invoices.
6. Which document types are creditable (tax invoice only?).
7. Refund timing rules (3/6 months, 1 year, ~40 working days): confirm against the official Prakas 576 and the 2023 instruction.

---

## Sources

- GDT (Lamy Mong), *Session on VAT Issues: The Case of GDT, Cambodia*, IMF–Japan High-Level Tax Conference, 25 Sept 2025: https://www.imf.org/-/media/files/conferences/2025/tokyo/session-5-mr-lamy-mong-cambodia-session-on-vat-issues-the-case-of-gdt.pdf
- CamDX sandbox API: https://sbh-api.tsc.gov.kh/docs
- KPMG Cambodia, Procedures for requesting VAT input credits and VAT refund (2023)
- VDB Loi, Instruction on Guidelines for Requesting VAT Credits and Refunds (2023)
- Deloitte Cambodia, New procedure for requesting VAT credits and refunds (Sept 2023)
- DFDL, Cambodia VAT refund updates (Prakas 576)
- Form VAT 200 (Return for Value Added Tax), GDT
