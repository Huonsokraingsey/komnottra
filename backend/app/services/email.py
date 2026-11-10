"""Transactional email via Resend (https://resend.com/docs/api-reference/emails/send-email)."""
import logging
from datetime import datetime
from html import escape
from typing import Optional

import httpx

from app.config import settings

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

    html = f"""\
<!doctype html>
<html><body style="margin:0;padding:0;background:#F5EFE6;font-family:Arial,Helvetica,sans-serif;color:#1F1916;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#F5EFE6;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:480px;background:#FFFFFF;border-radius:16px;padding:32px;">
        <tr><td style="font-size:18px;font-weight:800;color:#7A222B;padding-bottom:24px;">Komnottra</td></tr>
        <tr><td style="font-size:14px;color:#6F655D;padding-bottom:6px;">{inviter} invited you to join</td></tr>
        <tr><td style="font-size:24px;font-weight:800;padding-bottom:16px;">{ws}</td></tr>
        <tr><td style="font-size:14px;line-height:1.6;color:#3D3530;padding-bottom:24px;">
          You'll join as {role_label}. Sign in with Google using <b>{escape(to)}</b>, then click <b>Join</b>.
        </td></tr>
        <tr><td style="padding-bottom:24px;">
          <a href="{escape(link)}" style="display:inline-block;background:#7A222B;color:#FFFFFF;text-decoration:none;font-weight:700;font-size:15px;padding:12px 24px;border-radius:10px;">Join {ws}</a>
        </td></tr>
        <tr><td style="font-size:12px;line-height:1.6;color:#8C8075;">
          This invite expires on {expiry}. If the button doesn't work, open this link:<br>
          <a href="{escape(link)}" style="color:#7A222B;word-break:break-all;">{escape(link)}</a>
        </td></tr>
        <tr><td style="font-size:12px;color:#A3968A;padding-top:24px;border-top:1px solid #EFE7DC;margin-top:24px;">
          Not expecting this? You can ignore this email.
        </td></tr>
      </table>
    </td></tr>
  </table>
</body></html>"""

    text = (
        f"{who} invited you to join {workspace_name} on Komnottra as {role_label}.\n\n"
        f"Sign in with Google using {to}, then click Join:\n{link}\n\n"
        f"This invite expires on {expiry}. Not expecting this? You can ignore this email.\n"
    )

    return _send(to, subject, html, text, reply_to=inviter_email)
