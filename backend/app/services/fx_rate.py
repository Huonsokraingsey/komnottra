"""
The live NBC official exchange rate (riel per US dollar).

NBC sets one official rate a day. Its own website refuses requests that aren't from a web
browser, so the rate is read from Frankfurter (settings.FX_RATE_URL), an open service that
republishes it. Each day's rate is kept in fx_rates. The rate is refreshed when the stored
one is older than FX_REFRESH_MINUTES, on the next request that needs it; if the source is
down, the last stored rate is used and the request goes on (it never fails because of this).

A workspace on "NBC live" (rate_mode NBC_AUTO) has its exchange_rate kept equal to the
latest NBC rate, so everything that converts amounts keeps reading workspace.exchange_rate.
A workspace on its own rate (MANUAL) is never touched.
"""
import logging
import threading
from datetime import date, datetime, timedelta
from typing import Any, Dict, Optional, Tuple

import httpx
from sqlalchemy.orm import Session

from app.config import settings
from app.database import SessionLocal
from app.models import FxRate, Workspace

logger = logging.getLogger(__name__)

PAIR = "USD/KHR"
SOURCE = "NBC"
NBC_AUTO = "NBC_AUTO"
MANUAL = "MANUAL"
RATE_MODES = (NBC_AUTO, MANUAL)

# A riel-per-dollar rate outside this range is a misread or a broken source, never used.
MIN_RATE = 1000.0
MAX_RATE = 10000.0

# After a failed refresh, wait this long before asking the source again.
RETRY_AFTER = timedelta(minutes=10)

# Tests swap in an httpx.MockTransport here.
_transport: Optional[httpx.BaseTransport] = None
_lock = threading.Lock()
_last_attempt: Optional[datetime] = None


class FxRateError(Exception):
    """The source didn't give a usable rate."""


def valid_rate(rate: float) -> bool:
    return MIN_RATE <= rate <= MAX_RATE


def fetch_latest() -> Tuple[float, date]:
    """Asks the source for the latest NBC USD->KHR rate: (rate, the day it's for)."""
    try:
        with httpx.Client(timeout=settings.FX_TIMEOUT_SECONDS, transport=_transport) as http:
            res = http.get(settings.FX_RATE_URL, headers={"Accept": "application/json"})
    except httpx.HTTPError as exc:
        raise FxRateError(f"no answer: {exc.__class__.__name__}") from exc
    if res.status_code != 200:
        raise FxRateError(f"status {res.status_code}")
    try:
        data = res.json()
        if isinstance(data, list):  # the /rates form answers with a list
            data = data[0]
        rate = float(data["rate"])
        rate_date = date.fromisoformat(str(data["date"]))
    except (ValueError, KeyError, IndexError, TypeError) as exc:
        raise FxRateError("unexpected answer") from exc
    if not valid_rate(rate):
        raise FxRateError(f"implausible rate {rate}")
    return rate, rate_date


def latest(db: Session) -> Optional[FxRate]:
    return (
        db.query(FxRate)
        .filter(FxRate.pair == PAIR)
        .order_by(FxRate.rate_date.desc(), FxRate.fetched_at.desc())
        .first()
    )


def _save(db: Session, rate: float, rate_date: date) -> FxRate:
    row = db.query(FxRate).filter(FxRate.pair == PAIR, FxRate.rate_date == rate_date).first()
    if row is None:
        row = FxRate(pair=PAIR, rate=rate, rate_date=rate_date, source=SOURCE)
        db.add(row)
    row.rate = rate
    row.fetched_at = datetime.utcnow()
    return row


def sync_workspaces(db: Session, rate: float) -> int:
    """Puts every workspace on NBC live on this rate. Returns how many changed."""
    return (
        db.query(Workspace)
        .filter(Workspace.rate_mode == NBC_AUTO, Workspace.exchange_rate != rate)
        .update({Workspace.exchange_rate: rate}, synchronize_session="fetch")
    )


def refresh() -> bool:
    """
    Fetches the latest rate, stores it and syncs NBC-live workspaces. False if it failed.
    Uses its own database session, so a failure never undoes the caller's unsaved changes.
    """
    db = SessionLocal()
    try:
        return _refresh(db)
    finally:
        db.close()


def _refresh(db: Session) -> bool:
    try:
        rate, rate_date = fetch_latest()
        current = latest(db)
        if current and current.rate_date > rate_date:
            # The source went back a day (e.g. a stale cache): keep the newer one.
            current.fetched_at = datetime.utcnow()
            db.commit()
            return True
        _save(db, rate, rate_date)
        changed = sync_workspaces(db, rate)
        db.commit()
        logger.info("NBC rate %s for %s (%d workspaces updated)", rate, rate_date, changed)
        return True
    except FxRateError as exc:
        logger.warning("NBC rate not refreshed: %s", exc)
    except Exception:  # e.g. two workers saving the same day at once
        logger.exception("NBC rate not saved")
    db.rollback()
    return False


def ensure_fresh(db: Session) -> Optional[FxRate]:
    """
    The latest NBC rate, refreshed first if it's older than FX_REFRESH_MINUTES (at most one
    attempt per RETRY_AFTER while the source is failing). None only if no rate was ever stored.
    """
    global _last_attempt
    row = latest(db)
    if not settings.FX_RATE_ENABLED:
        return row
    now = datetime.utcnow()
    if row and now - row.fetched_at < timedelta(minutes=settings.FX_REFRESH_MINUTES):
        return row
    with _lock:
        if _last_attempt and now - _last_attempt < RETRY_AFTER:
            return row
        _last_attempt = now
    if not refresh():
        return row  # failed: the pause above applies until RETRY_AFTER has passed
    with _lock:
        _last_attempt = None
    return latest(db)


def follow_nbc(db: Session, ws: Workspace, row: Optional[FxRate]) -> bool:
    """Puts one NBC-live workspace on the latest rate if it isn't already. True if changed."""
    if ws.rate_mode == NBC_AUTO and row and ws.exchange_rate != row.rate:
        ws.exchange_rate = row.rate
        return True
    return False


def view(row: Optional[FxRate]) -> Optional[Dict[str, Any]]:
    if row is None:
        return None
    return {
        "rate": row.rate,
        "date": row.rate_date.isoformat(),
        "source": row.source,
        "fetchedAt": row.fetched_at.isoformat() + "Z",
    }


def reset_for_tests() -> None:
    global _last_attempt
    _last_attempt = None
