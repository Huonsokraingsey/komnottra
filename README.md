# Komnottra (កំណត់ត្រា)

Smart Workplace Receipt and Expense Ledger for Cambodia.

Komnottra is a specialized expense management platform engineered for Cambodian enterprises, SMEs, and non-governmental organizations. It bridges the gap between frontline employee expense claims and back-office financial reconciliation by automating data extraction, tax compliance checks, and dual-currency accounting.

---

## Background and Problem Statement

In Cambodian workplace operations, finance departments routinely spend hundreds of hours each month manually recording receipts into spreadsheets:

- **Thermal paper degradation:** Paper receipts fade within weeks, resulting in unreadable audit trails and rejected deductions.
- **Dual-currency volatility:** Businesses transact concurrently in United States Dollars (USD) and Khmer Riel (KHR). Manual currency conversion in spreadsheets frequently introduces formula errors (such as `#REF!` or rounding discrepancies).
- **Tax compliance ambiguity:** Differentiating between tax-creditable VAT invoices bearing a General Department of Taxation (GDT) Vendor Taxpayer Identification Number (TIN) and informal petty cash slips (such as street vendors or ride-hailing services) requires tedious manual scrutiny.
- **Inflexible reporting:** Standard accounting packages do not cater to custom company chart of accounts, budget lines, or department-level tracking without extensive reconfiguration.

---

## Solution Overview

Komnottra streamlines receipt processing into a unified digital pipeline:

1. **Intelligent Document Capture:** Upload receipt photos directly from mobile devices or desktops. Google Gemini Vision AI parses key metadata within seconds.
2. **Human-in-the-Loop Review:** Extracted line items (vendor name, receipt number, date, currency, amounts, VAT, and vendor TIN) are presented in a structured form for verification prior to submission.
3. **Dual-Currency Ledger Engine:** Preserves original transaction values while calculating local currency equivalents using configurable exchange rates (including National Bank of Cambodia daily rates).
4. **Automated GDT Tax Validation:** Detects valid Cambodian Tax Identification Numbers (e.g., formats prefixed with K001 or L001) and flags informal or non-VAT expenditures for audit transparency.
5. **Dynamic Column Customization:** Workspace administrators can reorder, toggle visibility, and define mandatory fields according to organizational reporting requirements.
6. **Cambodian Standard Excel Export:** Generates formatted `.xlsx` workbooks containing summary cards, tax invoice breakdowns, and formula-free reconciliation tables ready for monthly filings.

---

## System Architecture and Technology Stack

- **Frontend Application:** Next.js 16 (App Router), React 19, TypeScript
- **Backend API:** Python FastAPI (REST API with OpenAPI / Swagger docs at `/docs`)
- **Database Layer:** SQLite managed with SQLAlchemy (PostgreSQL supported)
- **Artificial Intelligence Engine:** Google Gemini Vision (`google-genai` / `gemini-2.5-flash`)
- **Spreadsheet Generation:** OpenPyXL with Formula Injection Defense (CWE-1236)
- **Authentication:** Bcrypt (12 rounds) & JWT tokens (HS256) via HTTP-only cookies and Bearer tokens
- **Orchestration:** Docker Compose

---

## Project Structure

```text
komnottra/
├── frontend/               # 📁 Next.js 16 Web Application
│   ├── src/
│   │   ├── app/            # React 19 UI (pages, components, styles)
│   │   └── components/     # Reusable UI icons & cards
│   ├── public/             # Typography fonts and sample receipts
│   ├── next.config.ts      # Proxy rewrites connecting to backend
│   ├── package.json        # Frontend dependencies
│   ├── Dockerfile          # Production Next.js container
│   └── README.md
│
├── backend/                # 📁 FastAPI Python REST API
│   ├── app/
│   │   ├── core/           # Security, auth dependencies, formula sanitizers
│   │   ├── models/         # SQLAlchemy ORM models
│   │   ├── schemas/        # Pydantic v2 validation models
│   │   ├── services/       # Gemini OCR, currency engine, Excel export
│   │   ├── routers/        # API endpoints (/auth, /scan, /receipts, /workspace, /export)
│   │   └── main.py         # FastAPI application entrypoint & security middleware
│   ├── seed.py             # Database seeding script with demo accounts
│   ├── requirements.txt    # Python dependencies
│   ├── Dockerfile          # Hardened non-root Python container
│   └── README.md
│
├── docker-compose.yml      # Multi-container orchestration
├── package.json            # Top-level monorepo scripts
└── README.md               # Project documentation
```


---

## Getting Started

### Prerequisites

- Node.js version 18.18.0 or later (v20+ recommended)
- npm version 9 or later

### 1. Clone the Repository

```bash
git clone https://github.com/boooooth/turing-hackathon-komnottra.git
cd turing-hackathon-komnottra
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Environment Variables

Create a local `.env` file based on `.env.example`:

```bash
cp .env.example .env
```

Populate the configuration variables as appropriate:

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | SQLite connection string (e.g., `file:./dev.db`) |
| `NEXTAUTH_URL` | Yes | Base URL of the application (e.g., `http://localhost:3000`) |
| `NEXTAUTH_SECRET` | Yes | Secret string used for session signing |
| `JWT_SECRET` | Yes | Secret string used for JWT tokens |
| `GEMINI_API_KEY` | Recommended | Google Gemini API key for receipt OCR and metadata extraction |
| `GEMINI_MODEL` | Optional | Vision model name (defaults to `gemini-2.5-flash`) |
| `GOOGLE_CLIENT_ID` | Optional | Google OAuth Client ID for social sign-in |
| `GOOGLE_CLIENT_SECRET` | Optional | Google OAuth Client Secret for social sign-in |
| `AI_BASE_URL` | Optional | Custom OpenAI-compatible vision gateway endpoint |
| `AI_API_KEY` | Optional | API key for custom vision gateway |

### 4. Initialize Database Schema and Demo Data

Push the Prisma schema to create the local SQLite database and populate demo records:

```bash
npx prisma db push
npx tsx prisma/seed.ts
```

### 5. Launch the Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your web browser.

---

## Pre-Configured Demo Accounts

The seed script creates the following pre-configured demonstration accounts (default password: `komnottra2026`):

- **Workspace Admin (Finance Manager):** `admin@komnottra.kh`
  - Full permissions: customize columns, manage rates, export Excel, invite members.
- **Accountant / Auditor:** `accountant@komnottra.kh`
  - Ledger access: review pending submissions, audit VAT/TIN, verify totals.
- **Employee (Claimant):** `staff@komnottra.kh`
  - Mobile scanner access: capture receipts, review AI extractions, submit claims.

The landing and login pages also provide one-click demo access for rapid evaluation.

---

## Core Capabilities

### Receipt Extraction Pipeline

1. The client submits a receipt image (JPEG, PNG, WebP) to `/api/scan`.
2. The server dispatches the image along with custom organizational taxonomy (departments, expense codes) to Google Gemini Vision.
3. The response is validated and mapped against known Cambodian tax patterns.
4. The user inspects and confirms the fields on the verification screen before committing to the database.

### Dual-Currency Settlement

Receipts can be recorded in either USD or KHR:
- Original transaction figures (`amountExclVat`, `vat`, `total`) are retained verbatim.
- The base equivalent is derived via the configured workspace exchange rate (e.g., 4,000 KHR / USD).
- Summaries display both total USD and total KHR commitments without floating-point inaccuracies.

### General Department of Taxation (GDT) Identification

In Cambodia, valid VAT deduction requires a registered Taxpayer Identification Number (TIN). Komnottra:
- Distinguishes standard tax invoices from simplified receipts.
- Visualizes compliance status through clear ledger tags (Valid TIN vs Missing TIN).
- Flags potential audit issues before monthly tax returns are compiled.

### Column Customization

Workspaces can adapt Komnottra to match their existing chart of accounts:
- Rename headers to match internal terminology.
- Toggle visibility of optional columns (e.g., project codes, payment methods, claimant notes).
- Set required versus optional constraints on fields.

---

## Production Build

To build the project for production deployment:

```bash
npm run build
npm run start
```

Ensure environment variables in your production environment (such as Vercel, Docker, or a Linux VPS) are properly set prior to deployment.

---

## Backups and Photo Storage

**Receipt photos** live where `PHOTO_STORAGE` says: `local` (in `backend/uploads` on the server)
or `r2` (a Cloudflare R2 bucket, so the server itself keeps no photos). Either way they're only
handed out by the backend, to people in the workspace that owns them. To switch from `local` to
`r2`, fill in the `R2_PHOTOS_*` settings, set `PHOTO_STORAGE=r2`, restart, then copy the existing
photos once:

```bash
docker compose up -d --build backend
docker compose exec backend python -m app.photos_to_r2                 # copy (local copies kept)
docker compose exec backend python -m app.photos_to_r2 --delete-local  # once you've checked
```

**The database is backed up every night** at `BACKUP_HOUR` (03:00 Phnom Penh time) by the
`backup` container: a `pg_dump`, plus the photos while they're still on disk, **encrypted with
`BACKUP_PASSPHRASE`** and uploaded to the `R2_BACKUP_BUCKET` bucket. Backups older than
`BACKUP_KEEP_DAYS` (14) are deleted. If a backup fails, `BACKUP_ALERT_EMAIL` gets an email.
Keep `BACKUP_PASSPHRASE` in a password manager: without it the backups can't be opened.

Use two R2 buckets with **two separate API tokens** (each Object Read & Write on its own bucket
only), so the app can never touch the backups.

```bash
docker compose logs backup                                   # when the next backup runs, and how the last went
docker compose exec backup run.sh --once                     # back up now

# Restore. Always into a test database first (komnottra_restore), and check it:
docker compose exec backup restore.sh list
docker compose exec backup restore.sh 2026-11-20_0300
docker compose exec db psql -U postgres -d komnottra_restore -c "select count(*) from receipts"

# Then, for real (stop the app first, so nothing writes meanwhile):
docker compose stop backend billing frontend
docker compose exec backup restore.sh 2026-11-20_0300 --into komnottra --replace-live
docker compose start backend billing frontend
```

Photos in a backup (only while they were kept on disk) come back with
`--photos-to /some/folder`; copy them into `backend/uploads`.

---

## Admin Page

`/admin` is for Komnottra staff: the Google sign-in emails in `ADMIN_EMAILS` (comma-separated).
Everyone else gets "not found", and the backend checks every request, so removing an email takes
access away at once. Admins see an **Admin** link in the account menu.

- **Overview**: accounts per plan, money received this month, sign-ups, receipts scanned, and
  what needs attention: online payments that arrived but couldn't be applied (sort it out with
  the customer, then **Mark handled** with a note), "payment received" emails that didn't go out
  (**Send email again**), and paid plans renewing within 7 days that aren't paid yet.
- **Customers**: search and filter. Each customer's page shows **This month** and **Next
  month** as two cards (plan, what paid for it, the Enterprise deal, usage), then their
  payments and an activity log. The buttons are on the card they change:
  - **Start a plan** (on Free) or **Upgrade** (a bigger plan now, for the difference by the day)
  - **Record payment** or **Free month** for next month (any plan; a smaller one switches then)
  - **Edit deal** (Enterprise: receipts each month and workspaces, this month or next)
  - **End plan now** (to Free today, with a reason; refund outside the app first)
- **Payments**: every payment, newest first. **Mark as refunded** (with how) once you've sent
  the money back outside the app: the payment stays listed, marked refunded, and stops counting
  as money received. It doesn't change the plan (end it separately if needed).

The rules: Smart and Growth always cost their listed price and have their listed limits.
Enterprise is a **deal** per customer (monthly price, receipts each month, workspaces), required
when it's recorded; a deal paid for next month starts on the billing date, and leaving
Enterprise ends it. One month ahead at most. A plan only changes by paying (or a free month,
recorded as $0 with no email) or by ending it; there's no editing a plan, dates or amounts.
Every change is logged with the plan before and after. The same things can be done from the
terminal with `python -m app.admin` (also logged). Admins see counts only, never receipts or photos.

---

## Security and Privacy Guidelines

- Never commit `.env` or sensitive credential files to version control.
- Ensure `JWT_SECRET` and `NEXTAUTH_SECRET` use cryptographically secure random values in production environments.
- Receipt uploads containing sensitive personal or financial information should be stored on private storage systems in enterprise deployments.

---

## License

This project is released under the MIT License.
