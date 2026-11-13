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
})

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.database import Base, engine, SessionLocal  # noqa: E402
import app.models  # noqa: E402,F401
from app.main import app  # noqa: E402
from app.core.rate_limit import limiter  # noqa: E402
from app.core.security import create_access_token  # noqa: E402
from app.models.entities import User, Workspace, WorkspaceInvite  # noqa: E402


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
    def _make(email: str, role: str = "MEMBER", workspace: Workspace | None = None) -> User:
        user = User(email=email, name=email.split("@")[0], role=role,
                    workspace_id=workspace.id if workspace else None)
        db.add(user)
        db.commit()
        db.refresh(user)
        return user
    return _make


@pytest.fixture
def owner_with_invites(db, make_user):
    """An owner, their workspace, and two pending invites."""
    ws = Workspace(name="Acme")
    db.add(ws)
    db.commit()
    owner = make_user("owner@acme.test", role="OWNER", workspace=ws)
    invites = []
    for email in ("dara@acme.test", "sokha@acme.test"):
        inv = WorkspaceInvite(workspace_id=ws.id, email=email, role="MEMBER", invited_by_id=owner.id)
        db.add(inv)
        invites.append(inv)
    db.commit()
    return owner, [i.id for i in invites]
