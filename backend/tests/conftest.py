"""
Test setup: a throwaway SQLite database, in-memory rate-limit counters (no Redis),
and no real Google / Gemini / email credentials. Environment variables are set
before the app is imported, so they win over any local .env file.
"""
import os
import tempfile

_db_dir = tempfile.mkdtemp(prefix="komnottra-test-")
os.environ.update({
    "ENVIRONMENT": "test",
    "DATABASE_URL": f"sqlite:///{_db_dir}/test.db",
    "SECRET_KEY": "test-secret-key-that-is-long-enough-1234567890",
    "GEMINI_API_KEY": "test",
    "GEMINI_MODEL": "test",
    "REDIS_URL": "",          # in-memory counters
    "RATE_LIMIT_ENABLED": "true",
    "GOOGLE_CLIENT_ID": "",
    "GOOGLE_CLIENT_SECRET": "",
    "RESEND_API_KEY": "",
    "UPLOAD_DIR": os.path.join(_db_dir, "uploads"),
    # Never reach a real service from tests, whatever the local .env says: photos stay in
    # the throwaway folder above (R2 tests use moto), no payment provider, no admins.
    "PHOTO_STORAGE": "local",
    "R2_ENDPOINT": "",
    "R2_PHOTOS_BUCKET": "",
    "R2_PHOTOS_ACCESS_KEY_ID": "",
    "R2_PHOTOS_SECRET_ACCESS_KEY": "",
    "PAYMENT_PROVIDER": "",
    "CUTLUY_API_KEY": "",
    "CUTLUY_WEBHOOK_SECRET": "",
    "ADMIN_EMAILS": "",
    # CamDX off: tests that need it turn it on with a fake registry (test_supplier_check.py).
    "CAMDX_ENABLED": "false",
    "CAMDX_API_TOKEN": "",
    # No live NBC rate: tests that need it use a fake source (test_fx_rate.py).
    "FX_RATE_ENABLED": "false",
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine, SessionLocal  # noqa: E402
import app.models  # noqa: E402,F401
from app.main import app  # noqa: E402
from app.core.rate_limit import limiter  # noqa: E402
from app.core.security import create_access_token  # noqa: E402
from app.models.entities import User, Workspace, WorkspaceInvite, WorkspaceMember  # noqa: E402


@pytest.fixture(autouse=True)
def fresh_state():
    """Every test starts with empty tables and zeroed rate-limit counters."""
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    limiter.reset()
    yield


@pytest.fixture
def client():
    return TestClient(app)


@pytest.fixture
def db():
    session = SessionLocal()
    yield session
    session.close()


def auth_headers(user: User) -> dict:
    return {"Authorization": f"Bearer {create_access_token({'userId': user.id, 'email': user.email})}"}


@pytest.fixture
def make_user(db):
    """A user, optionally added to a workspace with the given role there."""
    def _make(email: str, role: str = "MEMBER", workspace: Workspace | None = None) -> User:
        user = User(email=email, name=email.split("@")[0])
        db.add(user)
        db.flush()
        if workspace:
            db.add(WorkspaceMember(workspace_id=workspace.id, user_id=user.id, role=role))
            user.current_workspace_id = workspace.id
        db.commit()
        db.refresh(user)
        return user
    return _make


@pytest.fixture
def make_workspace(db, make_user):
    """A workspace owned by `owner` (on their plan), with them as OWNER."""
    def _make(name: str, owner: User) -> Workspace:
        ws = Workspace(name=name, owner_id=owner.id)
        db.add(ws)
        db.flush()
        db.add(WorkspaceMember(workspace_id=ws.id, user_id=owner.id, role="OWNER"))
        owner.current_workspace_id = ws.id
        db.commit()
        db.refresh(ws)
        return ws
    return _make


@pytest.fixture
def owner_with_invites(db, make_user, make_workspace):
    """An owner, their workspace, and two pending invites."""
    owner = make_user("owner@acme.test")
    ws = make_workspace("Acme", owner)
    # The Free plan has one seat; these tests are about rate limits, not seats.
    from app.services.subscriptions import get_subscription, set_plan_now
    set_plan_now(db, get_subscription(db, owner.id), "SMART")
    invites = []
    for email in ("dara@acme.test", "sokha@acme.test"):
        inv = WorkspaceInvite(workspace_id=ws.id, email=email, role="MEMBER", invited_by_id=owner.id)
        db.add(inv)
        invites.append(inv)
    db.commit()
    return owner, [i.id for i in invites]


# ---------------------------------------------------------------------------
# Scanning: upload photos to the tray, then read them (Gemini is always faked)
# ---------------------------------------------------------------------------

def make_png(color: str = "white") -> bytes:
    import io
    from PIL import Image
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color).save(buf, format="PNG")
    return buf.getvalue()


PNG = make_png()
GEMINI_READ = {"vendor": "Brown Coffee", "total": 4.5, "currency": "USD"}


def upload(client, user, png: bytes = PNG):
    """Puts one photo in the user's tray. Returns the response."""
    return client.post("/api/tray", headers=auth_headers(user), files={"file": ("r.png", png, "image/png")})


def read(client, user, stack_id: str, result=GEMINI_READ, error: Exception | None = None):
    """Reads a stack with Gemini faked (returning `result`, or raising `error`). Returns the response."""
    from unittest.mock import AsyncMock, patch
    fake = AsyncMock(side_effect=error) if error else AsyncMock(return_value=result)
    with patch("app.services.tray.extract_receipt_with_gemini", new=fake):
        return client.post(f"/api/tray/stacks/{stack_id}/read", headers=auth_headers(user))


def scan(client, user, result=GEMINI_READ, error: Exception | None = None):
    """Upload one photo and read it straight away: the old one-step scan. Returns the last response."""
    up = upload(client, user)
    if up.status_code != 200:
        return up
    return read(client, user, up.json()["stack"]["id"], result, error)
