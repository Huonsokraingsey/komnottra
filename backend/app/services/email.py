"""Transactional email via Resend (https://resend.com/docs/api-reference/emails/send-email)."""
import logging
from datetime import date, datetime
from html import escape
from typing import Optional

import httpx

from app.config import settings
from app.core.billing_dates import format_day

logger = logging.getLogger(__name__)

RESEND_URL = "https://api.resend.com/emails"


def email_enabled() -> bool:
    return bool(settings.RESEND_API_KEY and settings.EMAIL_FROM and settings.APP_URL)


def _send(to: str, subject: str, html: str, text: str, reply_to: Optional[str] = None) -> bool:
    """Sends one email. Never raises: returns False and logs on any failure."""
    if not email_enabled():
        logger.info("Email not configured (RESEND_API_KEY / EMAIL_FROM / APP_URL); skipping send.")
        return False

    payload = {"from": settings.EMAIL_FROM, "to": [to], "subject": subject, "html": html, "text": text}
    if reply_to:
        payload["reply_to"] = reply_to

    try:
        res = httpx.post(
            RESEND_URL,
            json=payload,
            headers={"Authorization": f"Bearer {settings.RESEND_API_KEY}"},
            timeout=10.0,
        )
    except httpx.HTTPError as exc:
        logger.warning("Resend request failed: %s", exc.__class__.__name__)
        return False

    if res.status_code >= 300:
        # Resend error bodies hold a message, never the API key.
        logger.warning("Resend rejected email (%s): %s", res.status_code, res.text[:300])
        return False
    return True


def _layout(rows: str) -> str:
    """The Komnottra email frame around some table rows."""
    return f"""\
<!doctype html>
<html><body style="margin:0;padding:0;background:#F5EFE6;font-family:Arial,Helvetica,sans-serif;color:#1F1916;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5EFE6;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:16px;padding:32px;">
        <tr><td style="font-size:18px;font-weight:800;color:#7A222B;padding-bottom:24px;">Komnottra</td></tr>
{rows}
      </table>
    </td></tr>
  </table>
</body></html>"""


def _button(link: str, label: str) -> str:
    """`label` must already be HTML-escaped."""
    return f"""<tr><td style="padding-bottom:24px;">
          <a href="{escape(link)}" style="display:inline-block;background:#7A222B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;padding:12px 24px;border-radius:10px;">{label}</a>
        </td></tr>"""


def send_invite_email(
    *,
    to: str,
    invite_id: str,
    workspace_name: str,
    inviter_name: Optional[str],
    inviter_email: Optional[str],
    role: str,
    expires_at: Optional[datetime],
) -> bool:
    link = f"{settings.APP_URL.rstrip('/')}/join/{invite_id}"
    who = inviter_name or "Someone"
    role_label = "an owner" if role == "OWNER" else "a member"
    expiry = expires_at.strftime("%d %b %Y") if expires_at else "in 7 days"

    # Workspace and inviter names are user input: escape them for HTML.
    ws, inviter = escape(workspace_name), escape(who)
    subject = f"{who} invited you to join {workspace_name} on Komnottra"

    html = _layout(f"""\
        <tr><td style="font-size:14px;color:#6F655D;padding-bottom:6px;">{inviter} invited you to join</td></tr>
        <tr><td style="font-size:24px;font-weight:800;padding-bottom:16px;">{ws}</td></tr>
        <tr><td style="font-size:14px;line-height:1.6;color:#3D3530;padding-bottom:24px;">
          You'll join as {role_label}. Sign in with Google using <b>{escape(to)}</b>, then click <b>Join</b>.
        </td></tr>
        {_button(link, f"Join {ws}")}
        <tr><td style="font-size:12px;line-height:1.6;color:#8C8075;">
          This invite expires on {expiry}. If the button doesn't work, open this link:<br>
          <a href="{escape(link)}" style="color:#7A222B;word-break:break-all;">{escape(link)}</a>
        </td></tr>
        <tr><td style="font-size:12px;color:#A3968A;padding-top:24px;border-top:1px solid #EFE7DC;margin-top:24px;">
          Not expecting this? You can ignore this email.
        </td></tr>""")

    text = (
        f"{who} invited you to join {workspace_name} on Komnottra as {role_label}.\n\n"
        f"Sign in with Google using {to}, then click Join:\n{link}\n\n"
        f"This invite expires on {expiry}. Not expecting this? You can ignore this email.\n"
    )

    return _send(to, subject, html, text, reply_to=inviter_email)


# ---------------------------------------------------------------------------
# Billing emails (sent by app/jobs/billing_daily.py and app/services/payments.py)
# ---------------------------------------------------------------------------

_day = format_day


def _how_to_pay() -> str:
    """Until online payment exists, customers pay by contacting us."""
    contact = settings.BILLING_CONTACT_EMAIL
    return f"reply to this email or write to {contact}" if contact else "reply to this email"


def send_renewal_reminder(
    *, to: str, name: Optional[str], plan_name: str, price_cents: Optional[int], renews_on: date, period_end: date
) -> bool:
    """7 days before the billing date, when the next period isn't paid yet."""
    link = f"{settings.APP_URL.rstrip('/')}/settings" if settings.APP_URL else ""
    price = f"${price_cents / 100:,.2f}" if price_cents is not None else "your agreed price"
    hello = f"Hi {name}," if name else "Hello,"
    subject = f"Your Komnottra {plan_name} plan renews on {_day(renews_on)}"
    how = _how_to_pay()

    html = _layout(f"""\
        <tr><td style="font-size:14px;color:#6F655D;padding-bottom:6px;">{escape(hello)}</td></tr>
        <tr><td style="font-size:22px;font-weight:800;padding-bottom:16px;">Your {escape(plan_name)} plan renews on {_day(renews_on)}</td></tr>
        <tr><td style="font-size:14px;line-height:1.6;color:#3D3530;padding-bottom:24px;">
          To keep {escape(plan_name)} for the next month, pay <b>{price}</b> before {_day(renews_on)}.
          If it isn't paid by then, your account moves to the Free plan that day and any extra workspaces lock
          (you can still view and export their receipts).<br><br>
          To pay, {escape(how)}.
        </td></tr>
        {_button(link, "See your plan") if link else ""}
        <tr><td style="font-size:12px;color:#A3968A;padding-top:24px;border-top:1px solid #EFE7DC;">
          Your current period ends on {_day(period_end)}.
        </td></tr>""")
    text = (
        f"{hello}\n\nYour Komnottra {plan_name} plan renews on {_day(renews_on)}. To keep it for the next month, "
        f"pay {price} before then. If it isn't paid, your account moves to the Free plan that day and any extra "
        f"workspaces lock (you can still view and export their receipts).\n\nTo pay, {how}.\n"
        + (f"\nSee your plan: {link}\n" if link else "")
    )
    return _send(to, subject, html, text, reply_to=settings.BILLING_CONTACT_EMAIL)


def _money(cents: int) -> str:
    return f"${cents / 100:,.2f}"


def send_payment_received(
    *,
    to: str,
    name: Optional[str],
    amount_cents: int,
    headline: str,
    details: str,
    next_payment: str,
    reference: str,
    paid_on: date,
) -> bool:
    """
    After every payment. `headline`, `details` and `next_payment` are plain sentences
    (built by app/services/payments.py, which knows what the payment did).
    """
    link = f"{settings.APP_URL.rstrip('/')}/settings" if settings.APP_URL else ""
    hello = f"Hi {name}," if name else "Hello,"
    amount = _money(amount_cents)
    contact = settings.BILLING_CONTACT_EMAIL
    questions = f"reply to this email or write to {contact}" if contact else "reply to this email"
    subject = f"Payment received: {amount} for Komnottra"

    html = _layout(f"""\
        <tr><td style="font-size:14px;color:#6F655D;padding-bottom:6px;">{escape(hello)}</td></tr>
        <tr><td style="font-size:22px;font-weight:800;padding-bottom:16px;">Payment received: {amount}</td></tr>
        <tr><td style="padding-bottom:20px;">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5EFE6;border-radius:12px;">
            <tr><td style="padding:16px 18px;font-size:14px;line-height:1.6;color:#1F1916;">
              <b>{escape(headline)}</b><br>{escape(details)}
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="font-size:14px;line-height:1.6;color:#3D3530;padding-bottom:24px;">{escape(next_payment)}</td></tr>
        {_button(link, "See your plan") if link else ""}
        <tr><td style="font-size:12px;line-height:1.6;color:#A3968A;padding-top:24px;border-top:1px solid #EFE7DC;">
          Reference {escape(reference)} · Paid {_day(paid_on)}<br>
          Questions? {escape(questions[0].upper() + questions[1:])}.
        </td></tr>""")
    text = (
        f"{hello}\n\nPayment received: {amount}\n\n{headline}\n{details}\n\n{next_payment}\n\n"
        f"Reference {reference} · Paid {_day(paid_on)}\n"
        f"Questions? {questions[0].upper() + questions[1:]}.\n"
        + (f"\nSee your plan: {link}\n" if link else "")
    )
    return _send(to, subject, html, text, reply_to=contact)


def send_plan_ended(*, to: str, name: Optional[str], plan_name: str, ended_on: date, locked_count: int) -> bool:
    """On the billing date, when a paid plan wasn't renewed and the account moved to Free."""
    link = f"{settings.APP_URL.rstrip('/')}/settings" if settings.APP_URL else ""
    hello = f"Hi {name}," if name else "Hello,"
    subject = f"Your Komnottra {plan_name} plan has ended"
    how = _how_to_pay()
    if locked_count:
        noun = "workspace is" if locked_count == 1 else "workspaces are"
        locked = f"{locked_count} {noun} now locked: you can still view and export their receipts. "
    else:
        locked = ""

    html = _layout(f"""\
        <tr><td style="font-size:14px;color:#6F655D;padding-bottom:6px;">{escape(hello)}</td></tr>
        <tr><td style="font-size:22px;font-weight:800;padding-bottom:16px;">Your {escape(plan_name)} plan ended on {_day(ended_on)}</td></tr>
        <tr><td style="font-size:14px;line-height:1.6;color:#3D3530;padding-bottom:24px;">
          It wasn't renewed, so your account is now on the Free plan. {escape(locked)}
          Nothing has been deleted.<br><br>
          Pay for a plan again and everything unlocks straight away. To pay, {escape(how)}.
        </td></tr>
        {_button(link, "See your plan") if link else ""}""")
    text = (
        f"{hello}\n\nYour Komnottra {plan_name} plan ended on {_day(ended_on)}. It wasn't renewed, so your account "
        f"is now on the Free plan. {locked}Nothing has been deleted.\n\nPay for a plan again and everything unlocks "
        f"straight away. To pay, {how}.\n" + (f"\nSee your plan: {link}\n" if link else "")
    )
    return _send(to, subject, html, text, reply_to=settings.BILLING_CONTACT_EMAIL)
