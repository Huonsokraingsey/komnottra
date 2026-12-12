from sqlalchemy import Column, String, Float, Boolean, Integer, Date, DateTime, ForeignKey, Text, UniqueConstraint
from sqlalchemy.orm import relationship
from datetime import datetime
import uuid
from app.core.workspace_defaults import DEFAULT_CATEGORIES_JSON, DEFAULT_DEPARTMENTS_JSON
from app.database import Base


def generate_uuid() -> str:
    return str(uuid.uuid4())


class User(Base):
    __tablename__ = "users"

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    email = Column(String, unique=True, index=True, nullable=False)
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

    # Company details printed on GDT reports
    company_tin = Column(String, nullable=True)
    company_address = Column(Text, nullable=True)
    name_km = Column(String, nullable=True)  # company name in Khmer

    # Locked when the owner's plan allows fewer workspaces than they have: it can be
    # viewed and exported, but nothing new can be added (see app/services/subscriptions.py).
    locked = Column(Boolean, nullable=False, default=False, server_default="false")

    # Stored as JSON strings
    departments = Column(Text, default=DEFAULT_DEPARTMENTS_JSON)
    expense_codes = Column(Text, default=DEFAULT_CATEGORIES_JSON)
    projects = Column(Text, default='["GA-2026 General admin", "TRN-09 Staff training", "BD-2026 Business dev"]')

    created_at = Column(DateTime, default=datetime.utcnow)

    owner = relationship("User", foreign_keys=[owner_id])
    members = relationship("WorkspaceMember", back_populates="workspace", cascade="all, delete-orphan")
    receipts = relationship("Receipt", back_populates="workspace", cascade="all, delete-orphan")
    photos = relationship("ReceiptPhoto", back_populates="workspace", cascade="all, delete-orphan")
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
    An account's plan and billing period (see app/services/billing.py). One row per
    person who owns workspaces, created on first use. Dates are Cambodia time.
    """
    __tablename__ = "subscriptions"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    plan = Column(String, nullable=False, default="FREE", server_default="FREE")

    # Every period starts on this day of the month (the month's last day when shorter).
    billing_day = Column(Integer, nullable=False)
    period_start = Column(Date, nullable=False)
    period_end = Column(Date, nullable=False)  # last day of the period, inclusive
    # Last day paid for. Equal to period_end until the next period is paid; None on Free.
    paid_until = Column(Date, nullable=True)
    # The plan already paid for the next period, when it differs (a downgrade).
    next_plan = Column(String, nullable=True)

    # The Enterprise deal for this period: receipts each month, workspaces, and the monthly
    # price agreed. Only counts while the plan is Enterprise; cleared when it isn't.
    receipt_limit_override = Column(Integer, nullable=True)
    workspace_limit_override = Column(Integer, nullable=True)
    deal_price_cents = Column(Integer, nullable=True)
    # The deal already paid for the next period, when that period is Enterprise. It
    # replaces the deal above on the billing date (see billing.roll_forward).
    next_receipt_limit = Column(Integer, nullable=True)
    next_workspace_limit = Column(Integer, nullable=True)
    next_deal_price_cents = Column(Integer, nullable=True)
    # The period (its start) in which the owner last chose which workspaces stay active.
    active_choice_period = Column(Date, nullable=True)

    # A paid plan that ran out unpaid: which one and when, for the "plan ended" email.
    lapsed_plan = Column(String, nullable=True)
    lapsed_on = Column(Date, nullable=True)
    # Emails already sent, so the daily job never sends one twice.
    reminder_sent_for = Column(Date, nullable=True)  # period_end the renewal reminder was for
    ended_email_sent_for = Column(Date, nullable=True)  # lapsed_on the "plan ended" email was for

    updated_at = Column(DateTime, default=datetime.utcnow)


class Payment(Base):
    """
    One payment for a plan: what it bought and which days it covers. Recorded by
    `python -m app.admin pay` for now, by the payment provider's webhook later.
    """
    __tablename__ = "payments"

    id = Column(String, primary_key=True, default=generate_uuid)
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plan = Column(String, nullable=False)
    kind = Column(String, nullable=False)  # NEW (from Free), RENEWAL (next period), UPGRADE (rest of this period)
    amount_cents = Column(Integer, nullable=False)
    currency = Column(String(3), nullable=False, default="USD", server_default="USD")
    status = Column(String, nullable=False, default="PAID", server_default="PAID")  # PAID or REFUNDED
    provider = Column(String, nullable=False)  # ADMIN (recorded by hand) or CUTLUY (online)
    provider_ref = Column(String, nullable=True, unique=True)  # the provider's id: the same payment never counts twice
    covers_from = Column(Date, nullable=False)
    covers_to = Column(Date, nullable=False)
    note = Column(String, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    paid_at = Column(DateTime, nullable=True)
    emailed_at = Column(DateTime, nullable=True)  # the "payment received" email; None = not sent (yet)
    # status REFUNDED: the money was sent back (outside the app). The row stays, for the history,
    # but no longer counts as money received. The plan isn't changed by it (see admin "end plan").
    refunded_at = Column(DateTime, nullable=True)
    refunded_by = Column(String, nullable=True)  # the admin's email, or "terminal"
    refund_note = Column(String, nullable=True)  # e.g. "sent back via ABA, ref 8812"


class Checkout(Base):
    """
    One "Pay" click: what the customer agreed to pay for, and the QR the payment provider
    gave for it. When the provider says it's paid, record_payment() applies it and the
    resulting Payment is linked here. See app/services/checkout.py.
    """
    __tablename__ = "checkouts"

    id = Column(String, primary_key=True, default=generate_uuid)  # our reference, sent to the provider
    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    plan = Column(String, nullable=False)
    kind = Column(String, nullable=False)  # NEW / UPGRADE / RENEWAL, as quoted
    amount_cents = Column(Integer, nullable=False)
    provider = Column(String, nullable=False)  # CUTLUY (FAKE in tests and local dev)
    provider_payment_id = Column(String, nullable=True, unique=True)
    # PENDING (waiting), PAID (applied), EXPIRED, FAILED, NEEDS_REVIEW (money arrived but
    # couldn't be applied as quoted: sorted out by hand, then RESOLVED with a note saying how).
    status = Column(String, nullable=False, default="PENDING", server_default="PENDING")
    provider_status = Column(String, nullable=True)  # the provider's own word: pending, scanned, paid…
    problem = Column(String, nullable=True)  # why it needs review
    qr_string = Column(Text, nullable=True)
    checkout_url = Column(String, nullable=True)
    expires_at = Column(DateTime, nullable=True)  # UTC
    payment_id = Column(String, ForeignKey("payments.id", ondelete="SET NULL"), nullable=True)
    handled_note = Column(String, nullable=True)  # NEEDS_REVIEW -> RESOLVED: what was done (e.g. "refunded via ABA")
    handled_by = Column(String, nullable=True)  # the admin's email, or "terminal"
    handled_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow)


class AdminAction(Base):
    """
    Everything done by hand to a customer's plan or payments, from the admin page or the
    terminal: who, what, when, and the plan before and after. Never edited or deleted.
    """
    __tablename__ = "admin_actions"

    id = Column(String, primary_key=True, default=generate_uuid)
    admin = Column(String, nullable=False)  # the admin's email, or "terminal"
    action = Column(String, nullable=False)  # PAYMENT, SET_PLAN, SET_LIMITS, RESEND_EMAIL, CHECKOUT_HANDLED
    # Kept when the customer's account is deleted, with their email for reading the log.
    user_id = Column(String, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    user_email = Column(String, nullable=True)
    summary = Column(String, nullable=False)  # one readable line
    details = Column(Text, nullable=True)  # JSON: before / after / note / references
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class AccountUsage(Base):
    """Receipts scanned in one billing period across all of an owner's workspaces. The limit is checked here."""
    __tablename__ = "account_usage"

    user_id = Column(String, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    period_start = Column(Date, primary_key=True)
    scans = Column(Integer, nullable=False, default=0, server_default="0")
    updated_at = Column(DateTime, nullable=True)


class WorkspaceUsage(Base):
    """Receipts scanned by one workspace in its owner's billing period, for the breakdown."""
    __tablename__ = "workspace_usage"

    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), primary_key=True)
    period_start = Column(Date, primary_key=True)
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
    __table_args__ = (UniqueConstraint("workspace_id", "gdt_document_id", name="uq_receipts_gdt_document"),)

    id = Column(String, primary_key=True, default=generate_uuid, index=True)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    claimant_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)

    date = Column(String, nullable=False)  # DD/MM/YYYY
    receipt_no = Column(String, nullable=True)
    payee = Column(String, nullable=False)  # "" when the shop name isn't known (never a stand-in)
    vendor_tin = Column(String, nullable=True, default="")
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
    # DRAFT (scanned, not submitted: only its claimant sees it), PENDING, APPROVED, REJECTED
    status = Column(String, default="PENDING")
    approved_by_id = Column(String, ForeignKey("users.id"), nullable=True)
    rejection_reason = Column(String, nullable=True)

    raw_extracted_json = Column(Text, nullable=True)
    created_at = Column(DateTime, default=datetime.utcnow)

    # Supplier check through CamDX (app/services/supplier_check.py). Empty = never checked.
    # tin_status: verified, mismatch, inactive, not_found or unverified.
    tin_status = Column(String, nullable=True)
    tin_checked_at = Column(DateTime, nullable=True)
    tin_request_id = Column(String, nullable=True)  # CamDX's id for the tax-registry answer
    supplier_check_json = Column(Text, nullable=True)  # the full result: message, supplier, notes

    # Added from a GDT e-invoice through CamDX (app/services/gdt_invoices.py), not scanned:
    # the MEF commercial document's id, e.g. COMMERCIAL-DOCUMENT-0018. One receipt per
    # document per workspace, so adding it twice is impossible.
    gdt_document_id = Column(String, nullable=True)

    workspace = relationship("Workspace", back_populates="receipts")
    claimant = relationship("User", foreign_keys=[claimant_id], back_populates="claimant_receipts")
    approved_by = relationship("User", foreign_keys=[approved_by_id], back_populates="approved_receipts")
    # Its photos, page 1 first (see ReceiptPhoto). Deleting the receipt deletes their rows;
    # the files themselves are deleted by the app after the commit.
    photos = relationship("ReceiptPhoto", back_populates="receipt", cascade="all, delete-orphan",
                          order_by="ReceiptPhoto.position", lazy="selectin")


class ReceiptPhoto(Base):
    """
    One uploaded photo (one page of a receipt). While receipt_id is empty the photo is in
    its uploader's tray: private to them, not read yet. Photos sharing a stack_id are the
    pages of one receipt, in `position` order (1, 2, 3). Reading a stack makes the draft
    receipt and fills in receipt_id on each of its photos.
    """
    __tablename__ = "receipt_photos"

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    uploaded_by_id = Column(String, ForeignKey("users.id"), nullable=False, index=True)
    image_url = Column(String, nullable=False)
    stack_id = Column(String, nullable=False, index=True)
    position = Column(Integer, nullable=False, default=1)
    receipt_id = Column(String, ForeignKey("receipts.id", ondelete="CASCADE"), nullable=True, index=True)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)

    workspace = relationship("Workspace", back_populates="photos")
    receipt = relationship("Receipt", back_populates="photos")


class ExchangeLog(Base):
    """
    Every call Komnottra makes to CamDX (outgoing) or answers through it (incoming): who,
    which service, when, the result and CamDX's request id. Never the data itself, never
    personal data or images. Never edited or deleted.
    """
    __tablename__ = "exchange_log"

    id = Column(String, primary_key=True, default=generate_uuid)
    direction = Column(String, nullable=False)  # outgoing or incoming
    # The workspace the call was made for (kept as text if the workspace is deleted).
    workspace_id = Column(String, nullable=True, index=True)
    counterparty = Column(String, nullable=False)  # e.g. MEF, MOC, MOT (or a consumer's member id)
    service = Column(String, nullable=False)  # the route, e.g. /mef/open-api/v1/tax-registrations
    request_id = Column(String, nullable=True)
    status_code = Column(Integer, nullable=True)  # empty when there was no answer (timeout)
    ok = Column(Boolean, nullable=False, default=False)
    summary = Column(String, nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, index=True)


class FxRate(Base):
    """
    The NBC official exchange rate, one row per currency pair and day, as published.
    Workspaces on "NBC live" (rate_mode NBC_AUTO) use the latest; kept so a day's rate
    can be looked up later.
    """
    __tablename__ = "fx_rates"
    __table_args__ = (UniqueConstraint("pair", "rate_date", name="uq_fx_rates_pair_date"),)

    id = Column(String, primary_key=True, default=generate_uuid)
    pair = Column(String, nullable=False)  # e.g. USD/KHR: riel per dollar
    rate = Column(Float, nullable=False)
    rate_date = Column(Date, nullable=False, index=True)  # the day NBC set this rate for
    source = Column(String, nullable=False)  # who set it, e.g. NBC
    fetched_at = Column(DateTime, default=datetime.utcnow, nullable=False)  # last confirmed


class DataGrant(Base):
    """
    An owner's consent for one outside organisation (a bank, a microfinance lender) to
    read this workspace's credit passport through CamDX (app/services/credit_passport.py).
    The consumer proves who it is with its CamDX member id and the grant's secret; only
    a hash of the secret is kept. A grant ends at expires_at or when revoked, whichever
    comes first, and is never deleted, so the access log keeps its meaning.
    """
    __tablename__ = "data_grants"

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    consumer_id = Column(String, nullable=False)    # the consumer's CamDX member id, e.g. BANK-ACLEDA
    consumer_name = Column(String, nullable=False)  # shown to the owner, e.g. ACLEDA Bank
    scope = Column(Text, nullable=False)            # JSON list of sections, e.g. ["identity", "sales"]
    purpose = Column(String, nullable=True)         # e.g. "Loan application"
    secret_hash = Column(String, nullable=False, unique=True)  # sha256 of the secret
    created_by_id = Column(String, ForeignKey("users.id"), nullable=False)
    created_at = Column(DateTime, default=datetime.utcnow, nullable=False)
    expires_at = Column(DateTime, nullable=False)
    revoked_at = Column(DateTime, nullable=True)
    last_used_at = Column(DateTime, nullable=True)


class VatReturn(Base):
    """
    A month's VAT return as the owner filed it in Komnottra (app/services/vat_refund.py):
    the VAT 200 boxes and the Box 20 lines at that moment, and the choice made with a
    credit: carry it forward (box 18, next month's box 05) or ask for a refund (box 17).
    A refund claim is submitted to GDT in simulation only (the CamDX sandbox is read-only):
    its reference, the per-line result and the decision date are made up here.
    """
    __tablename__ = "vat_returns"
    __table_args__ = (UniqueConstraint("workspace_id", "period", name="uq_vat_returns_period"),)

    id = Column(String, primary_key=True, default=generate_uuid)
    workspace_id = Column(String, ForeignKey("workspaces.id", ondelete="CASCADE"), nullable=False, index=True)
    period = Column(String, nullable=False)          # YYYY-MM
    choice = Column(String, nullable=False)          # REFUND or CARRY_FORWARD
    status = Column(String, nullable=False)          # FILED (carry forward) or SUBMITTED (refund asked)
    boxes = Column(Text, nullable=False)             # JSON {"05": 0, "06": ..., "18": ...}
    lines = Column(Text, nullable=False)             # JSON Box 20 lines, with the simulated result per line
    result = Column(Text, nullable=True)             # JSON: held-back lines, amounts, message
    reference = Column(String, nullable=True)        # simulated GDT reference for a refund claim
    decision_due = Column(String, nullable=True)     # ISO date, 40 working days after submitting
    filed_by_id = Column(String, ForeignKey("users.id"), nullable=False)
    filed_at = Column(DateTime, default=datetime.utcnow, nullable=False)
