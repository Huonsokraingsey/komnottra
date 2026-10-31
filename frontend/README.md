# Komnottra Frontend (Next.js 16 + React 19)

Smart workplace receipt ledger web client designed for Cambodian finance teams and employees.

---

## Features
- **Intelligent Receipt Scanner**: Mobile device camera & PC webcam capture with real-time compression.
- **Human-in-the-Loop Review**: Fast verification interface for AI-extracted fields (vendor, TIN, amounts, VAT).
- **Dual-Currency Ledger**: Live display in KHR and USD with active conversion rate indicators.
- **Approvals & Audit Trail**: Finance review queue with bulk approve/reject capabilities.
- **Export & Reporting**: Cambodian standard formatted Excel export.

---

## Local Development

```bash
cd frontend
npm install
npm run dev
```

The frontend will run on [http://localhost:3000](http://localhost:3000).

API calls (`/api/*` and `/uploads/*`) are automatically proxied to the FastAPI backend running on port `8000`.

---

## Standalone Deployment / Extracting to Separate Repo

This `frontend/` directory is 100% self-contained:
```bash
cp -r frontend/ ~/komnottra-web
cd ~/komnottra-web
git init && git add . && git commit -m "Initial commit: Komnottra Next.js Frontend"
```
