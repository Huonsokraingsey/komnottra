'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useConfirm } from '@/context/ConfirmContext';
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
import styles from '@/styles/dashboard.module.css';
import { CONTACT_EMAIL } from '@/lib/contact';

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
    <section id="invite" className={styles.sectionCard}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionHeadMain}>
          <div className={styles.sectionIcon}>
            <UserPlus size={18} />
          </div>
          <div>
            <h2 className={styles.sectionTitle}>Invite People</h2>
            <div className={styles.sectionDesc}>
              Use the Google email they sign in with. The invite only works for that account and expires after 7 days.
            </div>
          </div>
        </div>
        {usage && (
          <span className={styles.infoPill} title="Members plus pending invites">
            {usage.usersLimit === null
              ? `${usage.usersUsed} users · ${usage.planName}`
              : `${usage.usersUsed} / ${usage.usersLimit} users · ${usage.planName}`}
          </span>
        )}
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
        {full && (
          <div className={styles.warnBanner} role="status">
            <span>
              The {usage?.planName} plan includes {usage?.usersLimit} user{usage?.usersLimit === 1 ? '' : 's'} per workspace, and
              this one is full. Cancel a pending invite, or{' '}
              {usage?.isPlanOwner && usage.billing?.onlinePayment ? (
                <><Link href="/settings#plan">upgrade your plan</Link>.</>
              ) : usage?.isPlanOwner ? (
                `contact ${CONTACT_EMAIL} to upgrade.`
              ) : (
                'ask the workspace owner to upgrade.'
              )}
            </span>
          </div>
        )}

        <form onSubmit={submit} className={styles.inviteRow}>
          <input
            type="email"
            required
            className={styles.formInput}
            placeholder="name@gmail.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            aria-label="Email to invite"
          />
          <select
            className={styles.formInput}
            value={role}
            onChange={(e) => setRole(e.target.value as 'MEMBER' | 'OWNER')}
            aria-label="Role"
          >
            <option value="MEMBER">Member</option>
            <option value="OWNER">Owner</option>
          </select>
          <button type="submit" className={styles.btnPrimary} disabled={isSending || full}>
            <UserPlus size={15} /> {isSending ? 'Inviting…' : 'Invite'}
          </button>
        </form>

        {notice && (
          <div
            className={`${styles.noticeBox} ${notice.kind === 'success' ? styles.noticeBoxSuccess : styles.noticeBoxError}`}
            role="status"
          >
            {notice.text}
            {newLink && (
              <div className={styles.linkRow}>
                <code className={styles.linkCode}>{newLink}</code>
                <button type="button" className={styles.btnSecondary} onClick={copyNewLink}>
                  {copied ? <Check size={14} /> : <LinkIcon size={14} />}
                  {copied ? 'Copied!' : 'Copy link'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function PendingInviteRow({ invite, onChanged }: { invite: PendingInvite; onChanged: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const resendCooldown = useCountdown();
  const confirm = useConfirm();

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
  const cancel = async () => {
    const ok = await confirm({
      title: 'Cancel this invite?',
      message: `The link sent to ${invite.email} will stop working. You can invite them again later.`,
      confirmLabel: 'Cancel invite',
      cancelLabel: 'Keep it',
      tone: 'danger',
    });
    if (!ok) return;
    act(() =>
      fetch('/api/workspace/members', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteId: invite.id }),
      })
    );
  };

  return (
    <div className={styles.listRow}>
      <div className={styles.rowLeft}>
        <div className={`${styles.avatarCircle} ${styles.avatarMuted}`}>
          <Clock size={16} />
        </div>
        <div style={{ minWidth: 0 }}>
          <div className={styles.rowName}>{invite.email}</div>
          <div className={styles.rowSub}>
            {invite.role === 'OWNER' ? 'Owner' : 'Member'}
            {invite.invitedBy ? ` · invited by ${invite.invitedBy}` : ''}
            {' · '}
            {invite.isExpired ? (
              <span className={styles.expiredText}>expired</span>
            ) : (
              `expires ${formatDate(invite.expiresAt)}`
            )}
          </div>
          {error && <div className={styles.rowError}>{error}</div>}
          {info && <div className={styles.rowInfo}>{info}</div>}
        </div>
      </div>

      <div className={styles.rowActions}>
        {!invite.isExpired && (
          <button type="button" className={`${styles.btnSecondary} ${styles.btnSmall}`} onClick={copy} disabled={busy}>
            {copied ? <Check size={13} /> : <LinkIcon size={13} />}
            {copied ? 'Copied!' : 'Copy link'}
          </button>
        )}
        <button
          type="button"
          className={`${styles.btnSecondary} ${styles.btnSmall}`}
          onClick={resend}
          disabled={busy || resendCooldown.remaining > 0}
          title={
            resendCooldown.remaining > 0
              ? 'You can resend this invite again when the timer ends'
              : 'Email the invite again and give it another 7 days'
          }
        >
          <RotateCw size={13} />
          {resendCooldown.remaining > 0
            ? `Resend in ${formatCountdown(resendCooldown.remaining)}`
            : invite.isExpired
              ? 'Renew'
              : 'Resend'}
        </button>
        <button type="button" className={styles.btnDanger} onClick={cancel} disabled={busy}>
          Cancel
        </button>
      </div>
    </div>
  );
}

export default function TeamPage() {
  const { currentUser } = useCurrentUser();
  const isOwner = currentUser?.role === 'OWNER';
  // Nobody new can be invited into a locked workspace (removing people still works).
  const canInvite = isOwner && !currentUser?.workspaceLocked;

  const { members, pendingInvites, isLoading, isRefreshing: isRefreshingMembers, error: membersError } = useMembers();
  const { usage } = usePlanUsage();
  // Invites and cancellations change both the team and the seat count.
  const refreshTeam = useRefreshTeam();
  const removeMember = useRemoveMember();

  const confirm = useConfirm();
  const handleRemove = async (memberId: string) => {
    const member = members.find((m) => m.id === memberId);
    const who = member?.name || member?.email || 'this person';
    const ok = await confirm({
      title: `Remove ${who}?`,
      message: `They'll lose access to ${currentUser?.workspaceName || 'this workspace'} straight away. Receipts they submitted stay.`,
      confirmLabel: 'Remove',
      tone: 'danger',
    });
    if (!ok) return;
    removeMember.mutate(memberId);
  };

  return (
    <div className={styles.pageStack}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Team</h1>
          <p className={styles.pageSubtitle}>
            {isOwner
              ? `Manage who can access ${currentUser?.workspaceName || 'your workspace'}.`
              : `People in ${currentUser?.workspaceName || 'your workspace'}. Ask an owner to invite someone new.`}
          </p>
        </div>

        <button
          type="button"
          className={styles.btnSecondary}
          onClick={() => refreshTeam()}
          disabled={isRefreshingMembers}
          title="Refresh the member list"
        >
          <RefreshCw size={14} className={isRefreshingMembers ? styles.spin : ''} />
          <span>{isRefreshingMembers ? 'Refreshing…' : 'Refresh'}</span>
        </button>
      </div>

      {canInvite && <InviteForm onDone={async () => { await refreshTeam(); }} usage={usage} />}

      {isOwner && pendingInvites.length > 0 && (
        <section className={styles.sectionCard}>
          <div className={styles.sectionHead}>
            <div className={styles.sectionHeadMain}>
              <div className={styles.sectionIcon}>
                <Clock size={18} />
              </div>
              <div>
                <h2 className={styles.sectionTitle}>Pending Invites ({pendingInvites.length})</h2>
                <div className={styles.sectionDesc}>Waiting for these people to sign in with Google and click Join</div>
              </div>
            </div>
          </div>
          <div className={styles.listRows}>
            {pendingInvites.map((invite) => (
              <PendingInviteRow key={invite.id} invite={invite} onChanged={async () => { await refreshTeam(); }} />
            ))}
          </div>
        </section>
      )}

      {/* Members */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={styles.sectionIcon}>
              <Users size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Members ({members.length})</h2>
              <div className={styles.sectionDesc}>People currently working in this workspace</div>
            </div>
          </div>
        </div>

        {removeMember.error && (
          <div className={`${styles.noticeBox} ${styles.noticeBoxError}`} role="alert" style={{ marginBottom: '12px' }}>
            {removeMember.error.message}
          </div>
        )}

        {members.length === 0 ? (
          <div className={styles.emptyStateText} style={{ textAlign: 'center', padding: '24px' }}>
            {isLoading
              ? 'Loading team…'
              : membersError
                ? `${membersError.message} Click Refresh to try again.`
                : 'No members loaded. Click Refresh to try again.'}
          </div>
        ) : (
          <div className={styles.listRows}>
            {members.map((member) => {
              const initials = member.name
                ? member.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                : member.email.slice(0, 2).toUpperCase();
              const isSelf = member.id === currentUser?.userId;
              const isMemberOwner = member.role === 'OWNER';

              return (
                <div key={member.id} className={styles.listRow}>
                  <div className={styles.rowLeft}>
                    <div className={styles.avatarCircle}>{initials}</div>
                    <div style={{ minWidth: 0 }}>
                      <div className={styles.rowName}>
                        {member.name || member.email.split('@')[0]}
                        {isSelf && <span className={styles.youBadge}>YOU</span>}
                      </div>
                      <div className={styles.rowSub}>
                        {member.email}
                        {member.department ? ` · ${member.department}` : ''}
                      </div>
                    </div>
                  </div>

                  <div className={styles.rowActions}>
                    <span className={`${styles.tag} ${isMemberOwner ? styles.tagExpense : styles.tagNeutral}`}>
                      {isMemberOwner ? <Shield size={11} /> : <User size={11} />}
                      {isMemberOwner ? 'Owner' : 'Member'}
                    </span>

                    {/* The plan owner can't be removed: the workspace runs on their plan. */}
                    {isOwner && !isSelf && !member.isPlanOwner && (
                      <button
                        type="button"
                        className={styles.btnDanger}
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
            })}
          </div>
        )}
      </section>
    </div>
  );
}
