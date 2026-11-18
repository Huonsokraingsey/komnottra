"""
CutLuy (https://cutluy.com/docs): KHQR payments for Cambodian banks and wallets.

  create   POST {CUTLUY_API_URL}/payments  {amount, reference_id, metadata, idempotency_key}
           -> {id, status, amount, qr_string, checkout_url, expires_at, …}  (QR valid ~5 minutes)
  status   GET  {CUTLUY_API_URL}/payments/{id}
  webhook  POST to us, signed: X-CutLuy-Signature: t=<unix seconds>,v1=<hex HMAC-SHA256 of "t.body">

Amounts are USD. The API key and webhook secret stay on the server (.env).
"""
import hashlib
import hmac
import json
import logging
import time
from datetime import datetime, timezone
from decimal import Decimal, InvalidOperation
from typing import Any, Dict, Mapping, Optional

import httpx

from app.config import settings
from app.services.providers.base import (
    EXPIRED, FAILED, PAID, PENDING, SCANNED, ProviderError, ProviderPayment, WebhookError,
)

logger = logging.getLogger(__name__)

SIGNATURE_HEADER = "x-cutluy-signature"
SIGNATURE_MAX_AGE_SECONDS = 300
_STATES = {PENDING, SCANNED, PAID, EXPIRED, FAILED}
_EVENT_STATES = {"payment.completed": PAID, "payment.scanned": SCANNED,
                 "payment.expired": EXPIRED, "payment.failed": FAILED}


def _cents(amount: Any) -> Optional[int]:
    """"30.00" or 30 -> 3000."""
    if amount is None:
        return None
    try:
        return int((Decimal(str(amount)) * 100).quantize(Decimal(1)))
    except (InvalidOperation, ValueError):
        return None


def _utc(value: Optional[str]) -> Optional[datetime]:
    """An ISO timestamp as naive UTC (how the database stores times)."""
    if not value:
        return None
    try:
        moment = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is not None:
        moment = moment.astimezone(timezone.utc).replace(tzinfo=None)
    return moment


def _payment(data: Dict[str, Any], status: Optional[str] = None) -> ProviderPayment:
    state = str(data.get("status") or status or PENDING).lower()
    return ProviderPayment(
        id=str(data["id"]),
        status=state if state in _STATES else PENDING,
        amount_cents=_cents(data.get("amount")),
        reference=data.get("reference_id"),
        qr_string=data.get("qr_string"),
        checkout_url=data.get("checkout_url"),
        expires_at=_utc(data.get("expires_at")),
    )


def _header(headers: Mapping[str, str], name: str) -> Optional[str]:
    value = headers.get(name)
    if value is None:  # plain dicts aren't case-insensitive like request headers
        value = next((v for k, v in headers.items() if k.lower() == name), None)
    return value


def verify_signature(raw_body: bytes, header: Optional[str], secret: str, now: Optional[float] = None) -> None:
    """Raises WebhookError unless `header` is CutLuy's signature of this body, made in the last 5 minutes."""
    if not header:
        raise WebhookError("Missing signature.")
    parts = dict(item.split("=", 1) for item in header.split(",") if "=" in item)
    timestamp, signature = parts.get("t", "").strip(), parts.get("v1", "").strip()
    if not timestamp.isdigit() or not signature:
        raise WebhookError("Malformed signature.")
    expected = hmac.new(secret.encode(), timestamp.encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, signature):
        raise WebhookError("Signature doesn't match.")
    sent_at = int(timestamp)
    if sent_at > 10**12:  # milliseconds
        sent_at //= 1000
    if abs((now if now is not None else time.time()) - sent_at) > SIGNATURE_MAX_AGE_SECONDS:
        raise WebhookError("Signature is too old.")


class CutLuyProvider:
    name = "CUTLUY"

    def __init__(self) -> None:
        if not settings.CUTLUY_API_KEY:
            raise ProviderError("CutLuy isn't set up (CUTLUY_API_KEY).")

    def _request(self, method: str, path: str, body: Optional[dict] = None) -> Dict[str, Any]:
        try:
            res = httpx.request(
                method, f"{settings.CUTLUY_API_URL.rstrip('/')}{path}", json=body, timeout=15.0,
                headers={"Authorization": f"Bearer {settings.CUTLUY_API_KEY}"},
            )
        except httpx.HTTPError as exc:
            logger.warning("CutLuy request failed: %s", exc.__class__.__name__)
            raise ProviderError("The payment service didn't answer. Please try again.") from exc
        try:
            data = res.json()
        except ValueError:
            data = {}
        if res.status_code >= 300:
            # Error bodies hold a code and message, never the key.
            logger.warning("CutLuy %s %s -> %s %s", method, path, res.status_code, str(data)[:300])
            if res.status_code == 402:
                raise ProviderError("Online payment is unavailable right now. Please contact us to pay.")
            raise ProviderError("The payment service refused the request. Please try again.")
        return data

    def create_payment(self, *, amount_cents: int, reference: str, metadata: Dict[str, Any]) -> ProviderPayment:
        data = self._request("POST", "/payments", {
            "amount": float(Decimal(amount_cents) / 100),
            "reference_id": reference,
            "metadata": metadata,
            "idempotency_key": reference,
        })
        return _payment(data)

    def get_payment(self, payment_id: str) -> ProviderPayment:
        return _payment(self._request("GET", f"/payments/{payment_id}"))

    def parse_webhook(self, raw_body: bytes, headers: Mapping[str, str]) -> Optional[ProviderPayment]:
        if not settings.CUTLUY_WEBHOOK_SECRET:
            raise WebhookError("Webhook secret isn't set (CUTLUY_WEBHOOK_SECRET).")
        verify_signature(raw_body, _header(headers, SIGNATURE_HEADER), settings.CUTLUY_WEBHOOK_SECRET)
        try:
            event = json.loads(raw_body)
            payment = (event.get("data") or {}).get("payment")
        except (ValueError, AttributeError) as exc:
            raise WebhookError("Unreadable webhook.") from exc
        if not payment or not payment.get("id"):
            return None
        return _payment(payment, _EVENT_STATES.get(str(event.get("type"))))
