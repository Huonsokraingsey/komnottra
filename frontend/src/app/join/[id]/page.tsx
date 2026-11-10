'use client';

import React, { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { AlertTriangle, CheckCircle2, Clock, Mail, UserX } from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import styles from '@/app/page.module.css';

interface InviteDetails {
  id: string;
  workspaceName: string;
  invitedBy?: string | null;
  email: string; // masked unless it's the viewer's own email
  status: 'PENDING' | 'ACCEPTED' | 'CANCELLED' | 'EXPIRED';
  signedIn: boolean;
  emailMatches: boolean;
  isMember: boolean;
  inOtherWorkspace: boolean;
  viewerEmail?: string | null;
}

function GoogleIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
      <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z" />
      <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z" />
      <path fill="#FBBC05" d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z" />
      <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z" />
    </svg>
  );
}

export default function JoinPage() {
  const { id } = useParams<{ id: string }>();
  const [invite, setInvite] = useState<InviteDetails | null>(null);
  const [loadError, setLoadError] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isJoining, setIsJoining] = useState(false);
  const [joinError, setJoinError] = useState('');

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/workspace/invites/${encodeURIComponent(id)}`)
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (res.ok && data.invite) setInvite(data.invite);
        else setLoadError(res.status === 404 ? 'not_found' : 'failed');
      })
      .catch(() => !cancelled && setLoadError('failed'))
      .finally(() => !cancelled && setIsLoading(false));
    return () => {
      cancelled = true;
    };
  }, [id]);

  // Google sign-in, then come straight back to this page.
  const signIn = () => {
    window.location.href = `/api/auth/google?invite=${encodeURIComponent(id)}`;
  };

  const switchAccount = async () => {
    await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
    signIn();
  };

  const join = async () => {
    setIsJoining(true);
    setJoinError('');
    try {
      const res = await fetch(`/api/workspace/invites/${encodeURIComponent(id)}/accept`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        window.location.href = '/home'; // full load so the dashboard picks up the new session
        return;
      }
      setJoinError(data.error || 'Could not join this workspace.');
    } catch {
      setJoinError('Could not reach the server. Please try again.');
    }
    setIsJoining(false);
  };

  const goHome = () => {
    window.location.href = '/home';
  };

  let body: React.ReactNode;

  if (isLoading) {
    body = <p className={styles.joinText}>Loading invite…</p>;
  } else if (loadError || !invite) {
    body = (
      <>
        <div className={styles.joinIconBad}><AlertTriangle size={22} /></div>
        <h1 className={styles.joinTitle}>
          {loadError === 'not_found' ? 'Invite not found' : 'Could not load this invite'}
        </h1>
        <p className={styles.joinText}>
          {loadError === 'not_found'
            ? 'This invite link is not valid. Check that you copied the whole link, or ask the owner for a new one.'
            : 'Something went wrong. Please refresh the page and try again.'}
        </p>
      </>
    );
  } else if (invite.isMember) {
    body = (
      <>
        <div className={styles.joinIconGood}><CheckCircle2 size={22} /></div>
        <h1 className={styles.joinTitle}>You&apos;re already in {invite.workspaceName}</h1>
        <button type="button" className={styles.onboardingBtnPrimary} onClick={goHome}>
          Go to dashboard
        </button>
      </>
    );
  } else if (invite.status !== 'PENDING') {
    const messages = {
      EXPIRED: 'This invite has expired. Ask the owner to resend it.',
      CANCELLED: 'This invite was cancelled by the workspace owner.',
      ACCEPTED: 'This invite has already been used.',
    } as const;
    body = (
      <>
        <div className={styles.joinIconBad}><Clock size={22} /></div>
        <h1 className={styles.joinTitle}>This invite is no longer valid</h1>
        <p className={styles.joinText}>{messages[invite.status]}</p>
      </>
    );
  } else if (!invite.signedIn) {
    body = (
      <>
        <div className={styles.joinIconInvite}><Mail size={22} /></div>
        <p className={styles.joinKicker}>
          {invite.invitedBy ? `${invite.invitedBy} invited you to join` : 'You’re invited to join'}
        </p>
        <h1 className={styles.joinTitle}>{invite.workspaceName}</h1>
        <p className={styles.joinText}>
          Sign in with the Google account <b>{invite.email}</b>. This invite only works for that account.
        </p>
        <button type="button" className={styles.authGoogleBtn} onClick={signIn}>
          <GoogleIcon />
          <span>Sign in with Google</span>
        </button>
      </>
    );
  } else if (!invite.emailMatches) {
    body = (
      <>
        <div className={styles.joinIconBad}><UserX size={22} /></div>
        <h1 className={styles.joinTitle}>Wrong Google account</h1>
        <p className={styles.joinText}>
          This invite to <b>{invite.workspaceName}</b> is for <b>{invite.email}</b>. You&apos;re signed in as{' '}
          <b>{invite.viewerEmail}</b>.
        </p>
        <button type="button" className={styles.authGoogleBtn} onClick={switchAccount}>
          <GoogleIcon />
          <span>Switch account</span>
        </button>
      </>
    );
  } else if (invite.inOtherWorkspace) {
    body = (
      <>
        <div className={styles.joinIconBad}><AlertTriangle size={22} /></div>
        <h1 className={styles.joinTitle}>You&apos;re already in another workspace</h1>
        <p className={styles.joinText}>
          For now, an account can only belong to one workspace, so you can&apos;t join{' '}
          <b>{invite.workspaceName}</b> with <b>{invite.viewerEmail}</b>.
        </p>
        <button type="button" className={styles.onboardingBtnSecondary} onClick={goHome}>
          Back to my dashboard
        </button>
      </>
    );
  } else {
    body = (
      <>
        <div className={styles.joinIconInvite}><Mail size={22} /></div>
        <p className={styles.joinKicker}>
          {invite.invitedBy ? `${invite.invitedBy} invited you to join` : 'You’re invited to join'}
        </p>
        <h1 className={styles.joinTitle}>{invite.workspaceName}</h1>
        <p className={styles.joinText}>Signed in as <b>{invite.viewerEmail}</b>.</p>
        <button type="button" className={styles.onboardingBtnPrimary} onClick={join} disabled={isJoining}>
          {isJoining ? 'Joining…' : `Join ${invite.workspaceName}`}
        </button>
        {joinError && <div className={styles.inviteNoticeError} role="alert">{joinError}</div>}
      </>
    );
  }

  return (
    <div className={styles.authContainer}>
      <div className={styles.authCard}>
        <div className={styles.authBrandRow} style={{ justifyContent: 'center' }}>
          <div className={styles.logoBox} style={{ width: '40px', height: '40px' }}>
            <ReceiptIcon size={28} />
          </div>
          <div className={styles.authBrandText}>
            <span className={styles.authBrandName}>Komnottra</span>
            <span className={styles.authBrandKhmer}>កំណត់ត្រា</span>
          </div>
        </div>
        <div className={styles.joinBody}>{body}</div>
      </div>
    </div>
  );
}
