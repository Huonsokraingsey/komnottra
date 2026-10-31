# Komnottra FastAPI Backend

High-performance, secure Python REST API for Komnottra (កំណត់ត្រា) — Cambodia's smart workplace receipt and expense ledger.

---

## Security Architecture & Defense-in-Depth

Engineered following Google Tech Lead and OWASP Top 10 security standards:

1. **Multi-Tenancy Isolation (BOLA / IDOR Prevention)**
   - Every database query for receipts, members, and export is strictly bound to `current_user.workspace_id`.
   - Unauthorized tenant access returns `404 Not Found` (rather than `403`) to prevent object enumeration.

2. **File Upload Hardening**
   - **Magic Byte Verification**: Inspects actual binary headers using Pillow rather than trusting client MIME headers.
   - **EXIF Stripping**: Sanitizes camera metadata, GPS tags, and device identifiers from receipt images before storage.
   - **Path Traversal Protection**: Enforces sanitized random UUID filenames (`receipt-<uuid>.jpg`).

3. **Spreadsheet Formula Injection (CWE-1236)**
   - All exported Excel cells are sanitized: values starting with `=`, `+`, `-`, `@`, `\t`, `\r` are escaped with a leading apostrophe `'` to prevent remote code execution in Microsoft Excel.

4. **Authentication & Cryptography**
   - Timing-attack resistant password verification with `bcrypt` (12 rounds).
   - Cryptographically signed JWT tokens via `HS256`.
   - Dual authentication support: HTTP-only Cookies (SameSite=Lax) for web browsers and `Authorization: Bearer <token>` for native mobile apps/APIs.

5. **Defense-in-Depth HTTP Headers**
   - `X-Content-Type-Options: nosniff`
   - `X-Frame-Options: DENY`
   - `Referrer-Policy: strict-origin-when-cross-origin`
   - `Permissions-Policy: camera=(self), microphone=(), geolocation=()`

---

## Quickstart

### 1. Prerequisites
- Python 3.10+ (Python 3.13 tested)

### 2. Setup Virtual Environment & Install Dependencies
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

### 3. Initialize & Seed Database
```bash
python3 seed.py
```
Pre-configured demonstration accounts (default password: `komnottra2026`):
- **Owner / Manager:** `sokseyhaboth09@gmail.com`
- **Demo Owner:** `sokha@company.com`
- **Team Staff:** `channary.lim@company.com`, `dara.kim@company.com`, `vannak.sok@company.com`

### 4. Run Development Server
```bash
uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
```

---

## Interactive API Documentation

Once the server is running, open:
- **Swagger UI**: [http://localhost:8000/docs](http://localhost:8000/docs)
- **ReDoc**: [http://localhost:8000/redoc](http://localhost:8000/redoc)

---

## API Endpoints Overview

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/healthz` | Health check probe |
| `POST` | `/api/auth/login` | Email/password or 1-click demo login |
| `POST` | `/api/auth/register` | Register user and initialize workspace |
| `GET` | `/api/auth/me` | Fetch active user session |
| `POST` | `/api/auth/logout` | Clear session cookie |
| `POST` | `/api/scan` | Gemini Vision OCR receipt scanner |
| `GET` | `/api/receipts` | Scoped receipt ledger with live statistics |
| `POST` | `/api/receipts` | Create single or batch receipt claims |
| `PATCH` | `/api/receipts` | Update or batch approve/reject receipts |
| `DELETE` | `/api/receipts` | Delete receipt (tenant verified) |
| `GET` | `/api/workspace` | Workspace settings and dynamic columns |
| `PATCH` | `/api/workspace` | Update base currency, rate, columns (Owner only) |
| `POST` | `/api/workspace/create` | Create workspace with 18 default columns |
| `POST` | `/api/workspace/invite` | Join via invite code or invite by email |
| `GET` | `/api/workspace/members` | List active members and pending invites |
| `DELETE` | `/api/workspace/members` | Remove member or cancel invite |
| `GET` | `/api/export` | Download formatted `.xlsx` workbook |

---

## Standalone Deployment / Extracting to Separate Repo

This `backend/` directory is 100% self-contained. To move to a separate repository:
```bash
cp -r backend/ ~/komnottra-backend
cd ~/komnottra-backend
git init && git add . && git commit -m "Initial commit: Komnottra FastAPI backend"
```
