from sqlalchemy import Column, String, Float, Boolean, Integer, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid
from app.database import Base


def generate_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
    password_hash = Column(String, nullable=True)
    name = Column(String, nullable=True)
    image = Column(String, nullable=True)
    # The workspace the user last switched to. Only a preference: access always
    # comes from a WorkspaceMember row (see app/core/dependencies.py).
    current_workspace_id = Column(
        String,
        # use_alter: users and workspaces point at each other, so this key is added after both tables exist
        ForeignKey("workspaces.id", ondelete="SET NULL", use_alter=True, name="users_current_workspace_id_fkey"),
        nullable=True,
    )
    created_at = Column(DateTime, default=datetime.utcnow)

    memberships = relationship("WorkspaceMember", back_populates="user", cascade="all, delete-orphan")
    claimant_receipts = relationship("Receipt", back_populates="claimant", foreign_keys="Receipt.claimant_id")
    approved_receipts = relationship("Receipt", back_populates="approved_by", foreign_keys="Receipt.approved_by_id")


class Workspace(Base):
    __tablename__ = "workspaces"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    name = Column(String, nullable=False)
    # The account whose plan this workspace uses (receipts, seats). Not the same as
    # the OWNER role: an owner can invite co-owners, but only this person's plan pays.
    owner_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    base_currency = Column(String, default="KHR")  # KHR or USD
    exchange_rate = Column(Float, default=4100.0)
    rate_mode = Column(String, default="NBC_AUTO")
    flag_missing_tin = Column(Boolean, default=True)
    invite_code = Column(String, unique=True, index=True, default=generate_uuid)

    # Company details printed on GDT reports
    company_tin = Column(String, nullable=True)
    company_address = Column(Text, nullable=True)
    name_km = Column(String, nullable=True)  # company name in Khmer

    # Locked when the owner's plan allows fewer workspaces than they have: it can be
    # viewed and exported, but nothing new can be added (see app/services/subscriptions.py).
    locked = Column(Boolean, nullable=False, default=False, server_default="false")

    # Stored as JSON strings
    departments = Column(Text, default='["Administration", "Sales", "Engineering", "Operations"]')
    expense_codes = Column(Text, default='["6100 Office", "6200 Meals", "6300 Transport", "6400 Utilities"]')
    projects = Column(Text, default='["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev"]')

    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("User", foreign_keys=[owner_id])
    members = relationship("WorkspaceMember", back_populates="workspace", cascade="all, delete-orphan")
    receipts = relationship("Receipt", back_populates="workspace", cascade="all, delete-orphan")
    columns = relationship("WorkspaceColumn", back_populates="workspace", cascade="all, delete-orphan")
    invites = relationship("WorkspaceInvite", back_populates="workspace", cascade="all, delete-orphan")


class WorkspaceMember(Base):
    """A person's place in one workspace. Someone can belong to several workspaces."""
    __tablename__ = "workspace_members"
    __table_args__ = (UniqueConstraint("workspace_id", "user_id", name="uq_workspace_member"),)

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    role = Column(String, nullable=False, default="MEMBER")  # OWNER or MEMBER, in this workspace
    department = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    workspace = relationship("Workspace", back_populates="members")
    user = relationship("User", back_populates="memberships")


class Subscription(Base):
    """
    An account's plan (see app/core/plans.py). One row per person who owns workspaces,
    created on first use. A downgrade waits in scheduled_plan until scheduled_for.
    """
    __tablename__ = "subscriptions"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    plan = Column(String, nullable=False, default="FREE", server_default="FREE")
    scheduled_plan = Column(String, nullable=True)
    scheduled_for = Column(String(10), nullable=True)  # YYYY-MM-DD, Cambodia time
    # Custom numbers for one customer (deals, Enterprise); None means the plan's own.
    receipt_limit_override = Column(Integer, nullable=True)
    workspace_limit_override = Column(Integer, nullable=True)
    # The month (YYYY-MM) the owner last chose which workspaces stay active: once a month.
    active_choice_month = Column(String(7), nullable=True)
    updated_at = Column(DateTime, default=datetime.utcnow)


class AccountUsage(Base):
    """Receipts scanned in one month across all of an owner's workspaces. The limit is checked here."""
    __tablename__ = "account_usage"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    month = Column(String(7), primary_key=True)
    scans = Column(Integer, nullable=False, default=0, server_default="0")
    updated_at = Column(DateTime, nullable=True)


class WorkspaceUsage(Base):
    """Receipts scanned by one workspace in one month (YYYY-MM, Cambodia time), for the breakdown."""
    __tablename__ = "workspace_usage"

    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True)
    month = Column(String(7), primary_key=True)
    scans = Column(Integer, nullable=False, default=0, server_default="0")
    updated_at = Column(DateTime, nullable=True)


class WorkspaceInvite(Base):
    __tablename__ = "workspace_invites"

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    email = Column(String, nullable=False, index=True)
    role = Column(String, default="MEMBER")
    status = Column(String, default="PENDING")  # PENDING, ACCEPTED, CANCELLED (expiry comes from expires_at)
    invited_by_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    expires_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    workspace = relationship("Workspace", back_populates="invites")
    invited_by = relationship("User", foreign_keys=[invited_by_id])


class WorkspaceColumn(Base):
    __tablename__ = "workspace_columns"

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False)
    key = Column(String, nullable=False)
    label = Column(String, nullable=False)
    is_visible = Column(Boolean, default=True)
    is_required = Column(Boolean, default=False)
    order = Column(Integer, default=0)

    workspace = relationship("Workspace", back_populates="columns")


class Receipt(Base):
    __tablename__ = "receipts"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    claimant_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)

    date = Column(String, nullable=False)  # DD/MM/YYYY
    receipt_no = Column(String, nullable=True)
    payee = Column(String, nullable=False)
    vendor_tin = Column(String, nullable=True, default="—")
    description = Column(String, nullable=True)
    department = Column(String, nullable=True)
    project = Column(String, nullable=True)
    expense_code = Column(String, nullable=True)
    payment_method = Column(String, nullable=True)
    type = Column(String, nullable=False, default="EXPENSE", server_default="EXPENSE")  # EXPENSE or INCOME

    # Dual currency calculations
    currency = Column(String, default="KHR")
    rate = Column(Float, default=1.0)
    amount_excl_vat = Column(Float, default=0.0)
    vat = Column(Float, default=0.0)
    total = Column(Float, default=0.0)
    total_base_equiv = Column(Float, default=0.0)

    # Status & Audit
    status = Column(String, default="PENDING")  # PENDING, APPROVED, REIMBURSED, REJECTED
    approved_by_id = Column(String, ForeignKey("users.id"), nullable=True)
    rejection_reason = Column(String, nullable=True)

    image_url = Column(String, nullable=False)
    raw_extracted_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    workspace = relationship("Workspace", back_populates="receipts")
    claimant = relationship("User", foreign_keys=[claimant_id], back_populates="claimant_receipts")
    approved_by = relationship("User", foreign_keys=[approved_by_id], back_populates="approved_receipts")
