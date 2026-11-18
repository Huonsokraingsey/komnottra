"""
What every payment provider does for us, so the rest of billing never knows which one
is in use. Adding a provider (ABA PayWay later) means one more file next to this one.
"""
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Dict, Mapping, Optional, Protocol

# The provider's payment states, in CutLuy's words (others are mapped to these).
PENDING, SCANNED, PAID, EXPIRED, FAILED = "pending", "scanned", "paid", "expired", "failed"
FINAL_STATES = {PAID, EXPIRED, FAILED}


class ProviderError(Exception):
    """The provider couldn't be reached or refused the request. The message is safe to show."""


class WebhookError(Exception):
    """A webhook that isn't genuine (bad or old signature) or can't be read."""


@dataclass
class ProviderPayment:
    id: str  # the provider's payment id
    status: str  # one of the states above
    amount_cents: Optional[int] = None
    reference: Optional[str] = None  # our Checkout id, as we sent it
    qr_string: Optional[str] = None
    checkout_url: Optional[str] = None
    expires_at: Optional[datetime] = None  # UTC, naive


class PaymentProvider(Protocol):
    name: str  # stored on Checkout and Payment rows, e.g. "CUTLUY"

    def create_payment(self, *, amount_cents: int, reference: str, metadata: Dict[str, Any]) -> ProviderPayment:
        """A new QR payment. `reference` doubles as the idempotency key: retrying never makes two."""

    def get_payment(self, payment_id: str) -> ProviderPayment:
        """Where a payment stands now (for when a webhook is late)."""

    def parse_webhook(self, raw_body: bytes, headers: Mapping[str, str]) -> Optional[ProviderPayment]:
        """
        Checks the webhook is genuine (raises WebhookError if not) and returns the payment
        it's about, or None for events that don't concern a payment.
        """
