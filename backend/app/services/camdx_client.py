"""
The one place Komnottra talks to CamDX (Cambodia Data Exchange). Every call to a
government registry goes through here: nothing else in the app calls CamDX directly.

Today this is the hackathon sandbox (CAMDX_BASE_URL): a read-only REST API with a Bearer
token, routes like /mef/open-api/v1/tax-registrations, and lists paged with limit/offset.
Its lists can't be searched by TIN, so whole registries are fetched (they're small) and
kept in memory for CAMDX_CACHE_SECONDS; matching happens locally (supplier_check.py).
Moving to a real CamDX security server should only change this file and the settings.

Every real HTTP call is recorded as an Exchange (who was asked, what, the answer's status
and request id) so the caller can write it to the exchange log. Cache hits aren't calls,
so they aren't recorded.
"""
import threading
import time
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

import httpx

from app.config import settings

PAGE_SIZE = 100   # the sandbox's maximum
MAX_PAGES = 20    # a registry bigger than 2,000 rows isn't one to copy into memory


class CamdxError(Exception):
    """CamDX couldn't be reached or didn't answer usefully. Callers fail safe on this."""


@dataclass
class Exchange:
    """One HTTP call to CamDX, for the exchange log. Never holds the data itself."""
    service: str          # the route, e.g. /mef/open-api/v1/tax-registrations
    status_code: Optional[int]
    request_id: Optional[str]
    ok: bool
    summary: str          # one readable line: "25 records", "timed out", "HTTP 401"


def enabled() -> bool:
    return bool(settings.CAMDX_ENABLED and settings.CAMDX_API_TOKEN)


class CamdxClient:
    def __init__(self, base_url: str, token: str, timeout: float, cache_seconds: int,
                 transport: Optional[httpx.BaseTransport] = None):
        self._base_url = base_url.rstrip("/")
        self._token = token
        self._timeout = timeout
        self._cache_seconds = cache_seconds
        self._transport = transport
        self._cache: Dict[Tuple[str, Tuple[Tuple[str, str], ...]], Tuple[float, List[Dict[str, Any]]]] = {}
        self._lock = threading.Lock()

    def clear_cache(self) -> None:
        with self._lock:
            self._cache.clear()

    def list_all(self, path: str, params: Optional[Dict[str, str]] = None,
                 exchanges: Optional[List[Exchange]] = None) -> List[Dict[str, Any]]:
        """
        Every record of a list route (all pages), from the cache when it's fresh.
        Raises CamdxError when CamDX can't give a full answer: a partial registry would
        make a real supplier look unregistered.
        """
        key = (path, tuple(sorted((params or {}).items())))
        now = time.monotonic()
        with self._lock:
            hit = self._cache.get(key)
            if hit and hit[0] > now:
                return hit[1]

        items: List[Dict[str, Any]] = []
        with httpx.Client(base_url=self._base_url, timeout=self._timeout, transport=self._transport,
                          headers={"Authorization": f"Bearer {self._token}", "Accept": "application/json"}) as http:
            for _ in range(MAX_PAGES):
                # Next page starts after the rows actually received: a server may send fewer than asked.
                query = {**(params or {}), "limit": str(PAGE_SIZE), "offset": str(len(items))}
                body = self._get(http, path, query, exchanges)
                batch = body.get("items")
                total = body.get("total")
                if not isinstance(batch, list) or not isinstance(total, int):
                    raise CamdxError(f"{path} answered in an unexpected shape.")
                items.extend(x for x in batch if isinstance(x, dict))
                if len(items) >= total or not batch:
                    break
            else:
                raise CamdxError(f"{path} has more than {PAGE_SIZE * MAX_PAGES} records.")

        with self._lock:
            self._cache[key] = (time.monotonic() + self._cache_seconds, items)
        return items

    def _get(self, http: httpx.Client, path: str, query: Dict[str, str],
             exchanges: Optional[List[Exchange]]) -> Dict[str, Any]:
        def record(status_code, request_id, ok, summary):
            if exchanges is not None:
                exchanges.append(Exchange(path, status_code, request_id, ok, summary))

        try:
            res = http.get(path, params=query)
        except httpx.TimeoutException:
            record(None, None, False, "timed out")
            raise CamdxError(f"{path} timed out.")
        except httpx.HTTPError as e:
            record(None, None, False, f"couldn't connect ({type(e).__name__})")
            raise CamdxError(f"{path} couldn't be reached.")

        request_id = res.headers.get("x-correlation-id")
        if res.status_code != 200:
            record(res.status_code, request_id, False, f"HTTP {res.status_code}")
            raise CamdxError(f"{path} answered HTTP {res.status_code}.")
        try:
            body = res.json()
        except ValueError:
            record(res.status_code, request_id, False, "not JSON")
            raise CamdxError(f"{path} didn't answer JSON.")
        if not isinstance(body, dict):
            record(res.status_code, request_id, False, "unexpected shape")
            raise CamdxError(f"{path} answered in an unexpected shape.")
        count = len(body.get("items") or []) if isinstance(body.get("items"), list) else 0
        record(res.status_code, request_id, True, f"{count} records")
        return body


_client: Optional[CamdxClient] = None
_client_lock = threading.Lock()


def get_client() -> CamdxClient:
    """The shared client (one cache for the whole API process)."""
    global _client
    with _client_lock:
        if _client is None:
            _client = CamdxClient(
                settings.CAMDX_BASE_URL, settings.CAMDX_API_TOKEN or "",
                settings.CAMDX_TIMEOUT_SECONDS, settings.CAMDX_CACHE_SECONDS,
            )
        return _client
