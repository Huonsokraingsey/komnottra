"""
A pretend provider for tests and local development: no money moves. Payments live in
memory; `pay()` / `expire()` play the customer's part. Refused in production.
"""
import json
import uuid
from datetime import datetime, timedelta
from typing import Any, Dict, Mapping, Optional

from app.services.providers.base import EXPIRED, PAID, PENDING, ProviderPayment, WebhookError

QR_MINUTES = 5  # like CutLuy
WEBHOOK_HEADER = "x-fake-provider"
WEBHOOK_TOKEN = "fake-webhook"


class FakeProvider:
    name = "FAKE"
    payments: Dict[str, ProviderPayment] = {}  # shared by every instance in the process

    def create_payment(self, *, amount_cents: int, reference: str, metadata: Dict[str, Any]) -> ProviderPayment:
        for p in self.payments.values():  # same reference = the same payment (idempotent)
            if p.reference == reference:
                return p
        payment = ProviderPayment(
            id=f"fake_{uuid.uuid4().hex[:12]}", status=PENDING, amount_cents=amount_cents, reference=reference,
            qr_string=f"FAKE-KHQR|{reference}|{amount_cents}", checkout_url=None,
            expires_at=datetime.utcnow() + timedelta(minutes=QR_MINUTES),
        )
        self.payments[payment.id] = payment
        return payment

    def get_payment(self, payment_id: str) -> ProviderPayment:
        return self.payments[payment_id]

    def parse_webhook(self, raw_body: bytes, headers: Mapping[str, str]) -> Optional[ProviderPayment]:
        if headers.get(WEBHOOK_HEADER) != WEBHOOK_TOKEN:
            raise WebhookError("Not from the fake provider.")
        data = json.loads(raw_body)
        return ProviderPayment(id=data["id"], status=data["status"], amount_cents=data.get("amount_cents"),
                               reference=data.get("reference"))

    # The customer's side --------------------------------------------------

    def pay(self, payment_id: str, amount_cents: Optional[int] = None) -> ProviderPayment:
        p = self.payments[payment_id]
        p.status = PAID
        if amount_cents is not None:
            p.amount_cents = amount_cents
        return p

    def expire(self, payment_id: str) -> ProviderPayment:
        p = self.payments[payment_id]
        p.status = EXPIRED
        return p
