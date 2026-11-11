from sqlalchemy import Column, String, Float, Boolean, Integer, DateTime, ForeignKey, Text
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
    department = Column(String, nullable=True)
    image = Column(String, nullable=True)
    role = Column(String, default="MEMBER")  # OWNER or MEMBER
    workspace_id = Column(String, ForeignKey("workspaces.id"), nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    workspace = relationship("Workspace", back_populates="users")
    claimant_receipts = relationship("Receipt", back_populates="claimant", foreign_keys="Receipt.claimant_id")
    approved_receipts = relationship("Receipt", back_populates="approved_by", foreign_keys="Receipt.approved_by_id")


class Workspace(Base):
    __tablename__ = "workspaces"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    name = Column(String, nullable=False)
    owner_id = Column(String, nullable=True)
    base_currency = Column(String, default="KHR")  # KHR or USD
    exchange_rate = Column(Float, default=4100.0)
    rate_mode = Column(String, default="NBC_AUTO")
    flag_missing_tin = Column(Boolean, default=True)
    invite_code = Column(String, unique=True, index=True, default=generate_uuid)

    # Company details printed on GDT reports
    company_tin = Column(String, nullable=True)
    company_address = Column(Text, nullable=True)
    name_km = Column(String, nullable=True)  # company name in Khmer

    # Pricing plan (see app/core/plans.py) and an optional custom monthly receipt limit
    plan = Column(String, nullable=False, default="FREE", server_default="FREE")
    receipt_limit_override = Column(Integer, nullable=True)

    # Stored as JSON strings
    departments = Column(Text, default='["Administration", "Sales", "Engineering", "Operations"]')
    expense_codes = Column(Text, default='["6100 Office", "6200 Meals", "6300 Transport", "6400 Utilities"]')
    projects = Column(Text, default='["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev"]')

    created_at = Column(DateTime, default=datetime.utcnow)

    users = relationship("User", back_populates="workspace")
    receipts = relationship("Receipt", back_populates="workspace", cascade="all, delete-orphan")
    columns = relationship("WorkspaceColumn", back_populates="workspace", cascade="all, delete-orphan")
    invites = relationship("WorkspaceInvite", back_populates="workspace", cascade="all, delete-orphan")


class WorkspaceUsage(Base):
    """Receipts scanned by a workspace in one month (YYYY-MM, Cambodia time)."""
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
    workspace_id = Column(String, ForeignKey("workspaces.id"), nullable=False)
    key = Column(String, nullable=False)
    label = Column(String, nullable=False)
    is_visible = Column(Boolean, default=True)
    is_required = Column(Boolean, default=False)
    order = Column(Integer, default=0)

    workspace = relationship("Workspace", back_populates="columns")


class Receipt(Base):
    __tablename__ = "receipts"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    workspace_id = Column(String, ForeignKey("workspaces.id"), nullable=False, index=True)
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
