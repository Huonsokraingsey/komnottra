# CamDX Integration — Context for Komnottra

> **Status (2026-12-12):** features **A, A4 and A5 are built** (branch `feat/camdx-supplier-checks`):
> `services/camdx_client.py`, `services/supplier_check.py`, migration 0014, `POST /api/receipts/{id}/verify`,
> badges on Scan, Approvals and the Inspect screen, tests in `tests/test_supplier_check.py`.
> Turn on with `CAMDX_ENABLED=true` and `CAMDX_API_TOKEN` in `.env`. Not built yet: A2, A3, B, C, the admin exchange-log viewer, the Excel column.

This file gives the background and design rules for adding CamDX (Cambodia Data Exchange) to Komnottra for the CamDX hackathon. Read it before working on any CamDX code.

## 1. What CamDX is

- CamDX is Cambodia's **secure gateway for exchanging data** between organisations (government agencies, banks, businesses). It is built on the X-Road model (from Estonia).
- Its job is to **prevent data misuse and leaks**: it identifies who is asking, encrypts and signs each request, and logs every exchange.
- **CamDX does not own or store the data, and it does not grant access by itself.** (Stated in the hackathon briefing.)
- **The data provider stays the authority.** The organisation that holds the data decides who may access which data. Even if CamDX passes a request through, the provider can still refuse it.
- Every participant is a **member** with an identifier. A request carries the caller's identity, so the provider knows exactly who is asking.

### Roles
| Role | Meaning | Komnottra example |
|---|---|---|
| **Consumer** | Calls a service to get data | Komnottra asks GDT whether a TIN is valid |
| **Provider** | Offers a service, decides who may use it | Komnottra offers a business's verified expense data to a bank, but only if the business owner agreed |

Komnottra should be **both**. That is the core of the hackathon pitch.

## 2. Mock APIs

The hackathon gives teams **mock data APIs** to build against.

> **Wherever this file differs from the mock API docs, follow the mock API docs.**
> Tested on 2026-12-12 to check the idea fits. The mock is for testing only.

### Basics
- **Base URL:** `https://sbh-api.tsc.gov.kh`. Routes look like `/{ministry}/open-api/v1/{resource}` and `/{resource}/{id}`.
- **Spec:** `GET /openapi.json` (no token needed); docs page at `/docs`. Title "CamDX Hackathon Sandbox API" v0.4.0.
- **Read-only:** 154 `GET` routes over a synthetic dataset frozen at 2026-12-02. It does **not** connect to live CamDX.
- **Auth:** `Authorization: Bearer camdx_<32 chars>` on every route. No X-Road headers, no member IDs. Token goes in `.env` as `CAMDX_API_TOKEN` and is never committed.
- **Lists:** `limit` (1–100) and `offset`; response `{"items": [...], "total", "limit", "offset"}`. Only the filters listed in the spec are accepted: any other query parameter is a `400`.
- **Errors:** `{"code", "message", "correlation_id"}` with 400 / 401 / 403.
- **Request ID:** every response has an `x-correlation-id` header. Store it as `request_id` in `exchange_log`.
- **IDs** are fixed formats, e.g. `TAX-REGISTRATION-0001`, `ORGANIZATION-0014`. A malformed ID is a `400`, not a `404`.

### Routes Komnottra uses
| Route | Filters | Fields we need | Use |
|---|---|---|---|
| `GET /mef/open-api/v1/tax-registrations` | `organization_id`, `status` (**not** `tin`) | `tin`, `status` (ACTIVE/INACTIVE/UNKNOWN), `organization_id` | TIN check (feature A) |
| `GET /moc/open-api/v1/organizations` | `kind`, `area_id`, `status`, `owner_id` | `legal_name`, `company_registration_number`, `status` | Name match for TIN check |
| `GET /mef/open-api/v1/patents` | `company_single_id`, `tax_registration_id`, `status` | `tin`, `status` (ACTIVE/EXPIRED/REVOKED), `valid_until` | Supplier licence check (feature A2) |
| `GET /mef/open-api/v1/commercial-documents` | `document_type`, `supplier_id`, `buyer_id`, `status`, `total_amount[gt/lt…]` (**not** `document_ref`) | `document_type`, `document_ref`, `supplier_id`, `currency`, `net_amount`, `tax_amount`, `total_amount` (strings), `status` | Receipt match (feature A3) |
| `GET /mef/open-api/v1/tax-submissions` | `organization_id`, `period` (`YYYY-MM`), `direction` | `period`, `direction` (PURCHASE/SALE), `status`, `document_ids` | Optional: e-filing (feature D) |
| `GET /mot/open-api/v1/licenses` | `holder_type`, `holder_id`, `license_type`, `status`, `expiry_date[gt/lt…]` | `holder_id` (organisation), `license_type` (TOURISM), `status` (ACTIVE/SUSPENDED), `expiry_date` | Tourism licence check for hotels/guesthouses (feature A4) |
| `GET /moc/open-api/v1/service-applications` | `service_id`, `applicant_id`, `related_person_id`, `status` | `related_record_id` (organisation), `service_id`, `status` (DRAFT/SUBMITTED/UNDER_REVIEW/REJECTED) | Supplier registration history (feature A5) |

### What the data looks like
- 25 tax registrations, `TIN-0001` … `TIN-0025`, **all ACTIVE**, each linked to a BUSINESS organisation (e.g. `TIN-0001` → `ORGANIZATION-0014` "Samdech Sothearos handicraft workshop").
- 52 organisations (25 BUSINESS, 13 GOVERNMENT, 8 HEALTH_PROVIDER, 6 EDUCATION).
- 50 patents: 25 ACTIVE (2026), 25 EXPIRED (2025).
- 61 commercial documents (31 INVOICE, 10 RECEIPT, 10 PURCHASE_ORDER, 10 DELIVERY_NOTE), almost all VERIFIED. Amounts are decimal **strings**.
- 9 tourism licences (Ministry of Tourism), 8 ACTIVE, **1 SUSPENDED**: `ORGANIZATION-0015` "Tuol Tumpung guesthouse" (`TIN-0002`).
- 24 business-registration service applications (Ministry of Commerce): 21 UNDER_REVIEW, 1 SUBMITTED, 1 DRAFT, 1 REJECTED (`ORGANIZATION-0018` "Phum Pir mini mart", `TIN-0003`). These are **applications** (registration, review, record confirmation), not the current registration status: the authority for that is `organizations.status`.
- Data owners are organisations in the dataset: `ORGANIZATION-0011` General Department of Taxation, `ORGANIZATION-0010` Ministry of Commerce, `ORGANIZATION-0009` Ministry of Tourism. Use their names in the UI ("verified by GDT").
- **There is no exchange-rate (NBC) route.**

### Routes we don't use (on purpose)
Komnottra only uses business and tax data through CamDX, never citizens' personal records (principle 2, data minimisation).
- **Personal / identity:** `moi/people`, `identity-documents`, `identity-verifications` (ID cards, face-match scores), `households`, `civil-records`, `lost-reports`.
- **Social security / payroll:** `mlvt/coverages`, `mlvt/payment-statuses` (NSSF).
- **Health and social:** `moh/*` records, `mosvy/*`, `mop/coverages` (IDPoor), birth notices.
- **Unrelated:** `mpwt/*` (vehicles, roads, incidents), `moeys/*`, `mot/tourism-demand`, event notifications.
- **Possible later, low value now:** `verify/signature-checks` (26 of 27 results are UNKNOWN), `misti/products` + `misti/licenses`, `mop/geo-areas` (area names only), `moh/licenses` (clinic licences for medical claims).

### Consequences
- TINs can't be looked up directly: fetch all tax registrations and organisations once (≤ 100 each), cache them in `camdx_client` (e.g. 1 hour), match locally. Same for commercial documents (filter by `supplier_id` once the supplier is known).
- Mock TINs are `TIN-0001`, not `K001-…`. The Gemini prompt (`gemini_ocr.py`, `vendorTin`) asks for a TIN "starting with K or L", so it must also accept the mock format, or demo receipts will come back with an empty TIN.
- An inactive TIN can't be demoed (all are ACTIVE); `not_found` is demoed with a TIN outside the list, e.g. `TIN-0099`.

## 3. Design principles (follow these)

1. **Provider is the authority.** Never assume access just because a request came through CamDX. Always check permission in our own code before returning data.
2. **Data minimisation.** Ask for and return the least data needed. Prefer yes/no checks (e.g. "is this TIN valid and does it match this name?") over full records.
3. **Consent from the data owner.** When Komnottra is a provider, the **business (workspace owner/admin)** is the authority over its data. Access needs an explicit, scoped, time-limited grant that can be cancelled.
4. **Log everything.** Every outgoing and incoming exchange is recorded (who, what service, when, result, request ID). Logs are visible to admins and, for shared data, to the data owner.
5. **Fail safe.** If CamDX or a provider is down, the app keeps working: receipts are saved with verification status `unverified` / `pending` and can be retried. Never block receipt entry on an external call.
6. **Config-driven.** Security server URL, member identity and service codes come from env vars. Switching from the mock to a real sandbox should only need a config change.

## 4. Planned features

### A. TIN verification (Komnottra as consumer, from GDT)
- After `gemini_ocr` extracts a TIN, call the GDT TIN-check service through CamDX.
- Result stored on the receipt:
  - `verified` — the TIN exists and the name matches
  - `mismatch` — the TIN exists but the name differs (possible fake invoice)
  - `not_found` — the TIN does not exist
  - `unverified` — no TIN on the receipt, or the service was unavailable
- Show a badge (✅ / ⚠️ / ❌ / –) on the human-review screen, in approvals, and as a column in the Excel export.
- How, with the mock: TIN → `tax-registrations` (status must be ACTIVE) → its `organization_id` → `organizations.legal_name` → compare with the receipt's `payee` (case-insensitive, loose match: OCR names are often shortened).

### A2. Supplier licence check (consumer, from MEF patents) — new, from the mock
- For a verified TIN, look up its patent: ACTIVE → fine; EXPIRED/REVOKED → ⚠️ "supplier's business licence has expired".

### A3. Receipt match (consumer, from MEF commercial documents) — new, from the mock
- For a verified supplier, find a commercial document with the same `document_ref` (our `receipt_no`), currency and total.
- Found and VERIFIED → "receipt confirmed by GDT". Stronger than a TIN check: it shows this exact receipt exists.

### A4. Tourism licence check (consumer, from Ministry of Tourism) — new, from the mock
- For a verified supplier, look up `mot/licenses?holder_id=<organization_id>&license_type=TOURISM`.
- SUSPENDED or past `expiry_date` → ⚠️ "this guesthouse's tourism licence is suspended". No licence → no badge (most suppliers aren't in tourism).

### A5. Supplier registration history (consumer, from Ministry of Commerce) — new, from the mock
- Look up applications for the supplier's organisation. A REJECTED application → ℹ️ note for the reviewer, **not** a failure: the current status comes from `organizations.status`.
- Keep this low-key; never call a supplier "unregistered" based on an application alone.

### B. Official exchange rate (Komnottra as consumer, from NBC) — on hold
- **The mock has no NBC rate route.** Keep the workspace rate (`Workspace.exchange_rate`, already copied to `Receipt.rate`) until a real rate service exists.
- If time allows: add only `fx_rate_date` and `fx_rate_source` to receipts (`Receipt.rate` already holds the rate; no new `fx_rate` column), with source `workspace` for now.

### C. Consent-based sharing (Komnottra as provider)
- A workspace owner/admin creates a **data grant** for a consumer (e.g. a bank or donor):
  - consumer CamDX member ID and display name
  - allowed fields/scope (default: monthly totals + verification status; **no** receipt images, **no** staff names)
  - date range of data covered
  - expiry
  - can be cancelled at any time
- Komnottra exposes a provider endpoint (e.g. `GET /camdx/provider/expense-summary`) that:
  1. reads the caller's member ID from the CamDX request header
  2. finds an active, unexpired, not-cancelled grant for that caller and workspace
  3. returns **only** the fields in scope, or `403` if there is no valid grant
  4. writes an access log entry
- Owner sees an access log in Settings: "ACLEDA read your Q3 totals on 12 Dec 14:02".
- **The mock has nothing for this side**: no consumer will call us. For the demo, we play the bank ourselves (a script or small page calling our provider endpoint), identified by a mock organisation ID such as `ORGANIZATION-0011`.
- The business is identified by its TIN (`Workspace.company_tin` already exists).
- **Security:** the caller's identity comes from a header, and a header can be faked. In production the provider endpoint must only accept requests from the CamDX security server (network rules or mTLS), never from the public internet, and must not be reachable through the Next.js `/api` proxy. For the demo, protect it with a separate secret per consumer.

### E. Using the data beyond verification (taken out)

Books from GDT e-invoices, the fair-price check and the credit passport (with lender grants and the provider route) were built, then taken out to keep the product on VAT refunds. The code is in git history at commit 592ce39; migration 0018 drops the `data_grants` table. `receipts.gdt_document_id` stays: the VAT checks use it.

### F. VAT refund preparation (built: the VAT refund page, owners only)

- **Per purchase line** (EXPENSE receipts, waiting or approved), checked through CamDX: (1) seller TIN active (MEF tax registrations), (2) registered name (MOC), (3) GDT holds the tax invoice and it's valid (MEF commercial documents; a payment receipt such as DOC-0139 points to its invoice), (4) net and VAT match, (5) the supplier declared the sale (MEF tax submissions, SALE: in production only GDT can run this), (6) supplier patent valid on the invoice date, (7) a tax invoice with VAT on it, (8) not claimed twice, (9) invoice in this return's month. A fail = ❌ not creditable (box 06), a warning = ⚠️ held back, all pass = ✅; only approved ✅ lines count.
- **Form VAT 200** boxes 05–18 from the lines and our own SALE submissions (no-VAT sales to buyers in Cambodia → box 12, 10% → 14/15; exports, box 13 and Box 21, need customs declarations, which the sandbox lacks). Box 05 = last month's box 18. Due the 25th of the next month on E-Filing (the 20th on paper).
- **When a refund may be asked** (Instruction 018 MEF.GDT, 8 Aug 2023; Prakas 576, 19 Jun 2018): exporters and QIPs in any month with a credit (`workspaces.vat_refund_basis`, set on the page; exports in box 13 count too); everyone else once the credit has lasted more than three months in a row (month 4 of carried returns). Ask within a year of that, or GDT's 40-working-day timeline no longer applies; credits over three years old aren't refunded. Before then the page only offers carry forward, and the API refuses a refund (400).
- **Filing** (`vat_returns` table): carry forward (box 18) or ask for a refund (box 17). A refund claim is **simulated** (the sandbox is read-only): reference `SIM-VAT-…`, per-line result, decision 40 working days later. Withdraw to change it. Reminders when a refund can be asked, and when it's over a year late.
- **Pre-review for GDT** (the service to GDT): for every claimed invoice, the five checks GDT's desk review does by hand (TIN active, e-invoice verified, amounts match, supplier declared the sale, patent valid), already matched, with the CamDX request ID behind each source so the officer can re-run it. Purchases that failed are stopped before filing. What's left for GDT: the riel bank account, and customs papers for imports and exports. On the page and as the "GDT pre-review" sheet in the pack.
- **Form VAT 200 (PDF)** (`vat_form.py`): the real form, filled in. The page shows GDT's template pages with every value in place (Times, the template's purple); the owner can edit any field before filing (`vat_form_edits` keeps only what differs from Komnottra's figures; locked once filed, withdraw to change), and the checks say what doesn't add up: 11 = 05+08+10, VAT boxes at 10%, 16/17/18 against 11 and 15, a refund the business may not ask for, Box 20/21/22 totals against boxes 07+09, 13 and 14, text the PDF can't print (Khmer). The PDF is written directly (template page images + PDF base-14 Times, no PDF library). Ten rows per annex table; more rows add annex sheets (up to 5). Left blank for people: signature and seal, For Tax Official.
- **Refund pack** (Excel, laid out like Form VAT 200): VAT 200 page 1, Box 20 (fixed assets marked), Box 21 (exports: customs declarations to attach), Box 22, the checks, held-back lines, checklist (bank account, journals, returns for the credit months, customs), and the refund request letter only when a refund may be asked.
- The reader (Gemini) also returns `documentType` (tax invoice / commercial invoice / receipt) and a fixed-asset suggestion.
- Sandbox demo: TIN-0001 Samdech Sothearos. Its 4 GDT purchases give 1 ✅ (10,000៛ VAT) and 3 ❌ (0% VAT); its sales are all 0%, so it has a 10,000៛ credit. A typed-in paper invoice not in GDT's records and the payment receipt DOC-0139 (3,300៛ against a 2,200៛ invoice) show ⚠️. Every sandbox invoice is declared by its supplier, so check 5 only fails in the tests.

### D. Nice-to-have (only if time)
- CamDigiKey login
- GDT e-filing ledger export format
- Ministry of Commerce business-registration check for suppliers

## 5. Where the code goes (existing layout)

```
backend/app/
  services/camdx_client.py     NEW: single adapter for all CamDX calls (auth, URL building, timeouts, caching, logging)
  services/supplier_check.py   NEW (built): TIN check + tourism licence + registration note, using camdx_client
  services/tray.py             CHANGE (built): check runs after the draft is saved; never blocks the read
  routers/receipts.py          CHANGE (built): re-check when TIN or shop name is edited
  services/gemini_ocr.py       CHANGE (built): vendorTin prompt also accepts the mock format TIN-0001
  routers/share.py             NEW: CRUD for data grants (workspace OWNER only)
  routers/camdx_provider.py    NEW: provider endpoints called by consumers through CamDX
  routers/receipts.py          CHANGE: retry-verification endpoint
  services/excel_export.py     CHANGE: add "TIN status" column (+ "Rate source" if B is done)
backend/migrations/versions/   NEW migration 0014: exchange_log, data_grants, receipt verification fields
mock_camdx/                    NEW (only if needed): small FastAPI app for what the hackathon mock lacks (NBC rate)
docker-compose.yml             CHANGE: env vars for CamDX; optional mock service
frontend/src/app/(dashboard)/
  scan + approvals             badge for TIN status
  settings                     "Data sharing" section: grants list, create/cancel, access log
frontend/src/app/admin/        exchange log viewer (platform admins, ADMIN_EMAILS)
backend/tests/                 tests for camdx_client, supplier_check (built), grant checks (incl. expired/cancelled → 403)
```

Roles in the code: a workspace has only **OWNER** and **MEMBER** (`WorkspaceMember.role`). "Owner/admin" in this file means OWNER. "Admin" for the exchange log means the platform `/admin` page.

### Data model (draft)
- `exchange_log`: id, direction (`outgoing`/`incoming`), workspace_id, counterparty_member_id, service_code, request_id, status_code, result_summary, created_at. **Never store full personal data or images in the log.**
- `data_grants`: id, workspace_id, consumer_member_id, consumer_name, scope (JSON list of fields), data_from, data_to, expires_at, revoked_at, created_by, created_at.
- `receipts` new columns: tin_status, tin_checked_at, tin_request_id (+ fx_rate_date, fx_rate_source only if B is done; the rate itself is the existing `rate`).

### Env vars (draft)
```
CAMDX_ENABLED=true
CAMDX_BASE_URL=https://sbh-api.tsc.gov.kh
CAMDX_API_TOKEN=            # Bearer token from the organisers. Never commit it.
CAMDX_TIMEOUT_SECONDS=5     # optional, default 5
CAMDX_CACHE_SECONDS=3600    # optional: how long fetched registries are kept
# Later, for real CamDX (X-Road): security server URL, our member ID (X-Road-Client), service codes.
```

## 6. Demo script (what must work)

1. Scan a receipt with `TIN-0001` from "Samdech Sothearos handicraft workshop" → TIN verified through CamDX → ✅ badge on the review screen.
2. Scan a receipt with `TIN-0001` but another shop name → ⚠️ mismatch; with `TIN-0099` → ❌ not found.
   Bonus: a receipt from "Tuol Tumpung guesthouse" (`TIN-0002`) → TIN ✅ but ⚠️ tourism licence suspended.
3. Owner creates a grant: bank can see totals only, 30 days.
4. Bank calls the provider endpoint → gets only the allowed fields → entry appears in the owner's access log.
5. Owner cancels the grant → bank calls again → **403 refused**.
6. Admin opens the exchange log and sees every call.

Step 5 is the key moment: CamDX delivers the request, but the provider (the business, enforced by Komnottra) says no.

## 7. Pitch line

> "CamDX keeps the pipe secure. Komnottra makes sure the business stays the authority over its own data. GDT verifies the receipts, and the owner decides which bank or donor sees them."

## 8. Rules for implementation

- Keep existing security: rate limiting, input sanitising, Excel formula-injection protection, role checks. Apply them to the new endpoints too.
- All external calls go through `camdx_client.py`. No direct `httpx`/`requests` calls to CamDX elsewhere.
- Use timeouts and handle errors. External failures must not break receipt scanning or approval.
- Write pytest tests for grant logic (active, expired, revoked, wrong consumer, out-of-scope field).
- Don't commit real credentials. Mock values only in `.env.example`.