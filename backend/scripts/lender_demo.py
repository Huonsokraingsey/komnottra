"""
Plays the lender in a demo of the credit passport: asks Komnottra for a business's passport
the way a bank's CamDX node would (X-Road-Client = the bank's member id, Bearer = the grant
key the business owner gave it), and prints what comes back.

    python scripts/lender_demo.py --member BANK-ACLEDA --key kdx_... --tin TIN-0003

Run it before and after the owner revokes the grant: the second time Komnottra refuses.
Local demo only: in production the request arrives through Komnottra's CamDX security server.
"""
import argparse
import json
import sys
import uuid

import httpx


def main() -> int:
    ap = argparse.ArgumentParser(description="Ask Komnottra for a credit passport, as a lender would.")
    ap.add_argument("--member", required=True, help="the lender's CamDX member id, e.g. BANK-ACLEDA")
    ap.add_argument("--key", required=True, help="the grant key the business owner gave the lender")
    ap.add_argument("--tin", required=True, help="the business's TIN, e.g. TIN-0003")
    ap.add_argument("--url", default="http://127.0.0.1:8001", help="Komnottra's API (default: local)")
    args = ap.parse_args()

    res = httpx.get(f"{args.url.rstrip('/')}/camdx/provider/credit-passport", params={"tin": args.tin},
                    headers={"X-Road-Client": args.member, "Authorization": f"Bearer {args.key}",
                             "X-Correlation-Id": f"demo-{uuid.uuid4().hex[:8]}"}, timeout=30)
    print(f"HTTP {res.status_code}")
    try:
        print(json.dumps(res.json(), indent=2, ensure_ascii=False))
    except ValueError:
        print(res.text)
    return 0 if res.status_code == 200 else 1


if __name__ == "__main__":
    sys.exit(main())
