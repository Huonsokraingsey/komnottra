"""
The payment provider in use, from PAYMENT_PROVIDER: "cutluy", "fake" (local dev and tests,
never production), or unset = online payment off.
"""
from typing import Optional

from app.config import settings
from app.services.providers.base import PaymentProvider, ProviderError


def provider_name() -> Optional[str]:
    name = (settings.PAYMENT_PROVIDER or "").strip().lower()
    if name == "fake" and settings.ENVIRONMENT == "production":
        return None
    if name == "cutluy" and not settings.CUTLUY_API_KEY:
        return None
    return name if name in ("cutluy", "fake") else None


def online_payment_enabled() -> bool:
    return provider_name() is not None


def get_provider() -> PaymentProvider:
    """Raises ProviderError when online payment is off."""
    name = provider_name()
    if name == "cutluy":
        from app.services.providers.cutluy import CutLuyProvider
        return CutLuyProvider()
    if name == "fake":
        from app.services.providers.fake import FakeProvider
        return FakeProvider()
    raise ProviderError("Online payment isn't available yet. Please contact us to pay.")
