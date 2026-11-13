'use client';

import React, { useEffect, useState } from 'react';
import {
  Users,
  RefreshCw,
  Shield,
  User,
  UserPlus,
  Link as LinkIcon,
  Check,
  Clock,
  RotateCw,
} from 'lucide-react';
import { useCurrentUser } from '@/hooks/useSession';
import { usePlanUsage } from '@/lib/usePlanUsage';
import { useMembers, useRefreshTeam, useRemoveMember } from '@/hooks/useMembers';
import type { PendingInvite, PlanUsage } from '@/types';
import styles from '@/app/page.module.css';

type Notice = { kind: 'success' | 'error'; text: string } | null;

function formatDate(iso?: string | null): string {
  if (!iso) return '';
  // Backend sends UTC without a zone suffix; treat it as UTC.
  const d = new Date(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`);
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Matches the backend's per-invite resend cooldown (1 per 2 minutes). */
const RESEND_COOLDOWN_SECONDS = 120;

/** A seconds countdown; `start(n)` begins counting down from n. */
function useCountdown() {
  const [until, setUntil] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (until === null) return;
    const id = setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= until) setUntil(null);
    }, 1000);
    return () => clearInterval(id);
  }, [until]);

  const remaining = until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000));
  const start = (seconds: number) => {
    const t = Date.now();
    setNow(t);
    setUntil(t + seconds * 1000);
  };
  return { remaining, start };
}

function formatCountdown(seconds: number): string {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function inviteLink(id: string): string {
  return `${window.location.origin}/join/${id}`;
}

/** Owner-only: invite by Google email, then share the link. */
function InviteForm({ onDone, usage }: { onDone: () => Promise<void>; usage: PlanUsage | null }) {
  const full = !!usage && usage.usersLimit !== null && usage.usersUsed >= usage.usersLimit;
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<'MEMBER' | 'OWNER'>('MEMBER');
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<Notice>(null);
  const [newLink, setNewLink] = useState<string>('');
  const [copied, setCopied] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    setIsSending(true);
    setNotice(null);
    setNewLink('');
    try {
      const res = await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), role }),
      });
      const data = await res.json();
      if (data.success && data.invite) {
        setNotice({
          kind: 'success',
          text: data.emailSent
            ? `Invite emailed to ${data.invite.email}. You can also share the link yourself:`
            : data.message || `Invite ready for ${data.invite.email}. Send them this link:`,
        });
        setNewLink(inviteLink(data.invite.id));
        setEmail('');
        setRole('MEMBER');
        await onDone();
      } else {
        setNotice({ kind: 'error', text: data.error || 'Could not create the invite.' });
      }
    } catch {
      setNotice({ kind: 'error', text: 'Could not reach the server. Please try again.' });
    } finally {
      setIsSending(false);
    }
  };

  const copyNewLink = async () => {
    try {
      await navigator.clipboard.writeText(newLink);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard can be blocked; the link stays visible to copy by hand.
    }
  };

  return (
    <div id="invite" className={styles.settingsCard} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      <div className={styles.settingsCardHeader}>
        <div>
          <div className={styles.settingsCardTitle} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserPlus size={17} /> Invite people
          </div>
          <div className={styles.settingsCardDesc}>
            Use the Google email they sign in with. The invite only works for that account and expires after 7 days.
          </div>
        </div>
        {usage && (
          <span className={styles.usagePlanBadge} title="Members plus pending invites">
            {usage.usersLimit === null
              ? `${usage.usersUsed} users · ${usage.planName}`
              : `${usage.usersUsed} / ${usage.usersLimit} users · ${usage.planName}`}
          </span>
        )}
      </div>

      {full && (
        <div className={styles.reportsWarning} role="status" style={{ marginBottom: 0 }}>
          <span>
            Your {usage?.planName} plan includes {usage?.usersLimit} user{usage?.usersLimit === 1 ? '' : 's'}, and it&apos;s full.
            Cancel a pending invite, or contact <a href="mailto:support@komnottra.org">support@komnottra.org</a> to upgrade.
          </span>
        </div>
      )}

      <form onSubmit={submit} className={styles.inviteForm}>
        <input
          type="email"
          required
          className={styles.onboardingInput}
          placeholder="name@gmail.com"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          aria-label="Email to invite"
        />
        <select
          className={styles.inviteRoleSelect}
          value={role}
          onChange={(e) => setRole(e.target.value as 'MEMBER' | 'OWNER')}
          aria-label="Role"
        >
          <option value="MEMBER">Member</option>
          <option value="OWNER">Owner</option>
        </select>
        <button type="submit" className={styles.inviteSubmitBtn} disabled={isSending || full}>
          {isSending ? 'Inviting…' : 'Invite'}
        </button>
      </form>

      {notice && (
        <div className={notice.kind === 'success' ? styles.inviteNoticeSuccess : styles.inviteNoticeError} role="status">
          {notice.text}
          {newLink && (
            <div className={styles.inviteLinkRow}>
              <code className={styles.inviteLinkText}>{newLink}</code>
              <button type="button" className={styles.btnOutlineWarm} onClick={copyNewLink}>
                {copied ? <Check size={13} /> : <LinkIcon size={13} />}
                {copied ? 'Copied!' : 'Copy link'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function PendingInviteRow({ invite, onChanged }: { invite: PendingInvite; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const resendCooldown = useCountdown();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(inviteLink(invite.id));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      setError('Copy blocked by the browser.');
    }
  };

  const act = async (
    request: () => Promise<Response>,
    onResult?: (res: Response, data: { success?: boolean; retryAfter?: number }) => void
  ) => {
    setBusy(true);
    setError('');
    setInfo('');
    try {
      const res = await request();
      const data = await res.json();
      onResult?.(res, data);
      if (!data.success) setError(data.error || data.detail || 'Something went wrong.');
      else if (data.emailSent !== undefined) {
        if (data.emailSent) setInfo('Email sent.');
        else setError(data.message || 'Email not sent. Copy the link instead.');
      }
      await onChanged();
    } catch {
      setError('Could not reach the server.');
    } finally {
      setBusy(false);
    }
  };

  // After a resend (or if the server says to wait), lock the button and count down.
  const resend = () =>
    act(
      () => fetch(`/api/workspace/invites/${invite.id}/resend`, { method: 'POST' }),
      (res, data) => {
        if (res.status === 429) resendCooldown.start(data.retryAfter ?? 60);
        else if (data.success) resendCooldown.start(RESEND_COOLDOWN_SECONDS);
      }
    );
  const cancel = () => {
    if (!confirm(`Cancel the invite for ${invite.email}? The link will stop working.`)) return;
    act(() =>
      fetch('/api/workspace/members', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId: invite.id }),
      })
    );
  };

  return (
    <div className={styles.memberRow} style={{ flexWrap: 'wrap', gap: '10px' }}>
      <div className={styles.memberLeft}>
        <div className={styles.memberAvatar} style={{ background: '#E6DCCD', color: '#6F655D' }}>
          <Clock size={16} />
        </div>
        <div>
          <div className={styles.memberName}>{invite.email}</div>
          <div className={styles.memberEmail}>
            {invite.role === 'OWNER' ? 'Owner' : 'Member'}
            {invite.invitedBy ? ` · invited by ${invite.invitedBy}` : ''}
            {' · '}
            {invite.isExpired ? (
              <span style={{ color: '#BE123C', fontWeight: 700 }}>expired</span>
            ) : (
              `expires ${formatDate(invite.expiresAt)}`
            )}
          </div>
          {error && <div style={{ fontSize: '11px', color: '#BE123C', marginTop: '2px' }}>{error}</div>}
          {info && <div style={{ fontSize: '11px', color: '#15803D', marginTop: '2px' }}>{info}</div>}
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
        {!invite.isExpired && (
          <button type="button" className={styles.btnOutlineWarm} onClick={copy} disabled={busy}>
            {copied ? <Check size={13} /> : <LinkIcon size={13} />}
            {copied ? 'Copied!' : 'Copy link'}
          </button>
        )}
        <button
          type="button"
          className={styles.btnOutlineWarm}
          onClick={resend}
          disabled={busy || resendCooldown.remaining > 0}
          title={
            resendCooldown.remaining > 0
              ? 'You can resend this invite again when the timer ends'
              : 'Email the invite again and give it another 7 days'
          }
        >
          <RotateCw size={13} />{' '}
          {resendCooldown.remaining > 0
            ? `Resend in ${formatCountdown(resendCooldown.remaining)}`
            : invite.isExpired
              ? 'Renew'
              : 'Resend'}
        </button>
        <button type="button" className={styles.btnDangerSm} onClick={cancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function TeamPage() {
  const { currentUser } = useCurrentUser();
  const isOwner = currentUser?.role === 'OWNER';

  const { members, pendingInvites, isLoading, isRefreshing: isRefreshingMembers, error: membersError } = useMembers();
  const { usage } = usePlanUsage();
  // Invites and cancellations change both the team and the seat count.
  const refreshTeam = useRefreshTeam();
  const removeMember = useRemoveMember();

  const handleRemove = (memberId: string) => {
    if (!confirm('Are you sure you want to remove this user from the workspace?')) return;
    removeMember.mutate(memberId);
  };

  return (
    <div className={styles.teamContainer}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={24} /> Team
            </h2>
            <p style={{ fontSize: '13px', color: '#8C8075', margin: '4px 0 0 0' }}>
              {isOwner
                ? `Manage who can access ${currentUser?.workspaceName || 'your workspace'}.`
                : `People in ${currentUser?.workspaceName || 'your workspace'}. Ask an owner to invite someone new.`}
            </p>
          </div>

          <button
            type="button"
            className={styles.btnOutlineWarm}
            onClick={() => refreshTeam()}
            disabled={isRefreshingMembers}
            title="Refresh the member list"
          >
            <RefreshCw size={14} className={isRefreshingMembers ? styles.spinning : ''} />
            <span>{isRefreshingMembers ? 'Refreshing...' : 'Refresh'}</span>
          </button>
        </div>
      </div>

      {isOwner && <InviteForm onDone={async () => { await refreshTeam(); }} usage={usage} />}

      {isOwner && pendingInvites.length > 0 && (
        <div className={styles.settingsCard} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          <div className={styles.settingsCardHeader}>
            <div>
              <div className={styles.settingsCardTitle}>Pending invites ({pendingInvites.length})</div>
              <div className={styles.settingsCardDesc}>
                Waiting for these people to sign in with Google and click Join.
              </div>
            </div>
          </div>
          <div className={styles.membersList}>
            {pendingInvites.map((invite) => (
              <PendingInviteRow key={invite.id} invite={invite} onChanged={async () => { await refreshTeam(); }} />
            ))}
          </div>
        </div>
      )}

      {/* Active Members Card */}
      <div className={styles.settingsCard} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle}>Members ({members.length})</div>
            <div className={styles.settingsCardDesc}>
              People currently working in this workspace.
            </div>
          </div>
        </div>

        {removeMember.error && (
          <div className={styles.inviteNoticeError} role="alert" style={{ marginBottom: '12px' }}>
            {removeMember.error.message}
          </div>
        )}

        <div className={styles.membersList}>
          {members.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', color: '#8C8075', fontSize: '13px' }}>
              {isLoading
                ? 'Loading team…'
                : membersError
                  ? `${membersError.message} Click Refresh to try again.`
                  : 'No members loaded. Click Refresh to try again.'}
            </div>
          ) : (
            members.map((member) => {
              const initials = member.name
                ? member.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                : member.email.slice(0, 2).toUpperCase();
              const isSelf = member.id === currentUser?.userId;

              return (
                <div key={member.id} className={styles.memberRow}>
                  <div className={styles.memberLeft}>
                    <div className={styles.memberAvatar}>{initials}</div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className={styles.memberName}>{member.name || member.email.split('@')[0]}</span>
                        {isSelf && (
                          <span style={{ fontSize: '10px', background: '#F5EFE6', color: '#7A222B', padding: '1px 6px', borderRadius: '6px', fontWeight: 700 }}>
                            YOU
                          </span>
                        )}
                      </div>
                      <div className={styles.memberEmail}>{member.email}</div>
                      {member.department && (
                        <div style={{ fontSize: '11px', color: '#A3968A', marginTop: '2px' }}>
                          Dept: {member.department}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className={`${styles.memberRoleBadge} ${member.role === 'OWNER' ? styles.memberRoleOwner : styles.memberRoleMember}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      {member.role === 'OWNER' ? <Shield size={11} /> : <User size={11} />}
                      {member.role === 'OWNER' ? 'Owner' : 'Member'}
                    </span>

                    {isOwner && !isSelf && (
                      <button
                        type="button"
                        className={styles.btnDangerSm}
                        onClick={() => handleRemove(member.id)}
                        disabled={removeMember.isPending}
                        title="Remove user from workspace"
                      >
                        {removeMember.isPending && removeMember.variables === member.id ? 'Removing…' : 'Remove'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
