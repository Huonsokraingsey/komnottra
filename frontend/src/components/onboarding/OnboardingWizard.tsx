'use client';

import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ChevronLeft, Plus, X, Mail, Check, AlertCircle } from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { useAuthActions, useCurrentUser } from '@/hooks/useSession';
import type { MyInvite } from '@/types';
import styles from '@/app/page.module.css';

/** Invites addressed to the signed-in user's Google email, each with a Join button. */
function MyInvites({ invites, onJoined }: { invites: MyInvite[]; onJoined: () => Promise<void> }) {
  const [joiningId, setJoiningId] = useState<string>('');
  const [error, setError] = useState<string>('');

  const join = async (id: string) => {
    setJoiningId(id);
    setError('');
    try {
      const res = await fetch(`/api/workspace/invites/${id}/accept`, { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        await onJoined();
      } else {
        setError(data.error || 'Could not join this workspace.');
      }
    } catch {
      setError('Could not reach the server. Please try again.');
    } finally {
      setJoiningId('');
    }
  };

  return (
    <div className={styles.onboardingInviteList}>
      {invites.map((inv) => (
        <div key={inv.id} className={styles.onboardingInviteCard}>
          <div className={styles.onboardingInviteIcon}>
            <Mail size={18} />
          </div>
          <div className={styles.onboardingInviteText}>
            <div className={styles.onboardingInviteLabel}>You&apos;re invited to</div>
            <div className={styles.onboardingInviteName}>{inv.workspaceName}</div>
            <div className={styles.onboardingInviteMeta}>
              {inv.invitedBy ? `Invited by ${inv.invitedBy}` : 'Workspace invite'}
              {inv.role === 'OWNER' ? ' · as Owner' : ''}
            </div>
          </div>
          <button
            type="button"
            className={styles.onboardingInviteJoin}
            onClick={() => join(inv.id)}
            disabled={!!joiningId}
          >
            {joiningId === inv.id ? 'Joining…' : 'Join'}
          </button>
        </div>
      ))}
      {error && <div className={styles.inviteNoticeError} role="alert">{error}</div>}
    </div>
  );
}

/** Steps: 0 create (name, currency, rate), 1 invite team, 2 invite problems (only if any failed). */
const DEFAULT_RATE = 4100;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_INVITES = 20;

interface Draft {
  step: number;
  name: string;
  currency: 'KHR' | 'USD';
  rate: string;
  inviteEmails: string[];
}

interface InviteResult {
  email: string;
  ok: boolean;
  message: string;
}

/** 'first': no workspace yet (shown instead of the dashboard). 'another': a further workspace on the user's plan. */
type WizardMode = 'first' | 'another';

/** The setup is kept in this browser tab only, so a refresh doesn't lose it. */
function draftKey(userId: string, mode: WizardMode) {
  return `komnottra:onboarding-draft:${mode === 'another' ? 'another:' : ''}${userId}`;
}

function readDraft(userId: string, mode: WizardMode): Partial<Draft> | null {
  try {
    const raw = window.sessionStorage.getItem(draftKey(userId, mode));
    return raw ? (JSON.parse(raw) as Partial<Draft>) : null;
  } catch {
    return null;
  }
}

function clearDraft(userId: string, mode: WizardMode) {
  try {
    window.sessionStorage.removeItem(draftKey(userId, mode));
  } catch {
    // Nothing to clear.
  }
}

function parseRate(value: string): number | null {
  const n = parseFloat(value);
  return Number.isFinite(n) && n >= 1 ? n : null;
}

export function OnboardingWizard({ mode = 'first' }: { mode?: WizardMode }) {
  const router = useRouter();
  const { currentUser } = useCurrentUser();
  const { refreshSession: fetchSession, logout: handleLogout } = useAuthActions();
  const isAnother = mode === 'another';

  /** The new workspace is now the current one: show its dashboard. */
  const finish = async () => {
    await fetchSession();
    if (isAnother) router.push('/home');
  };

  const [step, setStep] = useState<number>(0);
  const [name, setName] = useState<string>('');
  const [currency, setCurrency] = useState<'KHR' | 'USD'>('KHR');
  const [rate, setRate] = useState<string>(String(DEFAULT_RATE));
  const [inviteEmails, setInviteEmails] = useState<string[]>([]);
  const [inviteInput, setInviteInput] = useState<string>('');

  const [error, setError] = useState<string>('');
  const [isCreating, setIsCreating] = useState<boolean>(false);
  const [inviteResults, setInviteResults] = useState<InviteResult[]>([]);
  const [myInvites, setMyInvites] = useState<MyInvite[]>([]);
  const draftLoaded = useRef(false);

  const userId = currentUser?.userId || '';

  // Bring back a setup in progress after a refresh.
  useEffect(() => {
    if (!userId || draftLoaded.current) return;
    draftLoaded.current = true;
    const d = readDraft(userId, mode);
    if (!d) return;
    if (typeof d.name === 'string') setName(d.name);
    if (d.currency === 'KHR' || d.currency === 'USD') setCurrency(d.currency);
    if (typeof d.rate === 'string') setRate(d.rate);
    if (Array.isArray(d.inviteEmails)) setInviteEmails(d.inviteEmails.filter((e) => typeof e === 'string'));
    if (d.step === 1 && typeof d.name === 'string' && d.name.trim()) setStep(1);
  }, [userId, mode]);

  // Save the setup as it changes (not once the workspace exists).
  useEffect(() => {
    if (!userId || !draftLoaded.current || step >= 2) return;
    const draft: Draft = { step, name, currency, rate, inviteEmails };
    try {
      window.sessionStorage.setItem(draftKey(userId, mode), JSON.stringify(draft));
    } catch {
      // Private mode or storage full: setup still works, it just won't survive a refresh.
    }
  }, [userId, mode, step, name, currency, rate, inviteEmails]);

  // Show any pending invites for this Google email above the "create" form (first workspace only).
  useEffect(() => {
    if (isAnother) return;
    let cancelled = false;
    fetch('/api/workspace/invites/mine')
      .then((res) => res.json())
      .then((data) => {
        if (!cancelled && data.success) setMyInvites(data.invites || []);
      })
      .catch(() => {
        // No invites shown; creating a workspace still works.
      });
    return () => {
      cancelled = true;
    };
  }, [isAnother]);

  const handleContinue = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setError('Please enter your company name.');
      return;
    }
    if (parseRate(rate) === null) {
      setError('Please enter an exchange rate, e.g. 4100.');
      return;
    }
    setError('');
    setStep(1);
  };

  const handleAddInvite = () => {
    const email = inviteInput.trim().toLowerCase();
    if (!email) return;
    if (!EMAIL_RE.test(email)) {
      setError(`"${inviteInput.trim()}" doesn't look like an email address.`);
      return;
    }
    if (email === currentUser?.email?.toLowerCase()) {
      setError("That's your own email. You'll be the owner.");
      return;
    }
    if (inviteEmails.length >= MAX_INVITES) {
      setError(`You can invite up to ${MAX_INVITES} people here. Add more later from the Team page.`);
      return;
    }
    setError('');
    if (!inviteEmails.includes(email)) setInviteEmails([...inviteEmails, email]);
    setInviteInput('');
  };

  const sendInvites = async (emails: string[]): Promise<InviteResult[]> => {
    const results: InviteResult[] = [];
    for (const email of emails) {
      try {
        const res = await fetch('/api/workspace/invite', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email, role: 'MEMBER' }),
        });
        const data = await res.json();
        if (data.success) {
          results.push({
            email,
            ok: !!data.emailSent,
            message: data.emailSent ? 'Invite emailed' : 'Invite saved, but the email didn’t send. Copy the link from the Team page.',
          });
        } else {
          results.push({ email, ok: false, message: data.error || 'Could not invite.' });
        }
      } catch {
        results.push({ email, ok: false, message: 'Could not reach the server.' });
      }
    }
    return results;
  };

  const handleLaunch = async (skipInvites: boolean) => {
    if (!name.trim() || isCreating) return;
    const rateNum = parseRate(rate);
    if (rateNum === null) {
      setError('Please enter a valid exchange rate.');
      setStep(0);
      return;
    }

    // Include an email typed but not added yet.
    let emails = skipInvites ? [] : inviteEmails;
    const pending = inviteInput.trim().toLowerCase();
    if (!skipInvites && pending) {
      if (!EMAIL_RE.test(pending)) {
        setError(`"${inviteInput.trim()}" doesn't look like an email address. Fix it or clear the box.`);
        return;
      }
      if (!emails.includes(pending) && pending !== currentUser?.email?.toLowerCase()) {
        emails = [...emails, pending];
      }
    }

    setIsCreating(true);
    setError('');
    try {
      const res = await fetch('/api/workspace/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: name.trim(), baseCurrency: currency, exchangeRate: rateNum }),
      });
      const data = await res.json();
      if (!data.success || !data.workspace) {
        const detail = typeof data.detail === 'string' ? data.detail : '';
        setError(data.error || detail || 'Could not create the workspace. Please try again.');
        return;
      }

      clearDraft(userId, mode);
      // The workspace exists now, so the new owner can send invites.
      const results = emails.length > 0 ? await sendInvites(emails) : [];
      if (results.some((r) => !r.ok)) {
        setInviteResults(results);
        setStep(2);
        return;
      }
      await finish();
    } catch {
      setError('Could not reach the server. Please check your connection and try again.');
    } finally {
      setIsCreating(false);
    }
  };

  if (!currentUser) return null;

  const errorBox = error ? (
    <div className={styles.onboardingError} role="alert">
      <AlertCircle size={16} />
      <span>{error}</span>
    </div>
  ) : null;

  const title =
    step === 2
      ? 'Your workspace is ready'
      : step === 1
        ? 'Invite your team'
        : isAnother
          ? 'Create another workspace'
          : myInvites.length > 0
            ? 'Join your team'
            : 'Create your workspace';
  const subtitle =
    step === 1
      ? `Add the Google emails of people who'll submit receipts. You can also do this later.`
      : step === 0
        ? isAnother
          ? "For another company. It uses your plan, and shares its monthly receipts with your other workspaces."
          : myInvites.length > 0
            ? 'You have an invite waiting. Join it, or create your own workspace below.'
            : 'Set up your company in a few seconds.'
        : '';

  return (
    <div className={styles.onboardingContainer}>
      <div className={styles.onboardingShell}>
        <div className={styles.onboardingHeader}>
          <div className={styles.logoBox} style={{ width: '56px', height: '56px' }}>
            <ReceiptIcon size={40} />
          </div>
          <div className={styles.onboardingWelcome}>
            <span>{isAnother ? currentUser.name : `Welcome, ${currentUser.name}!`}</span>
          </div>
          <h1 className={styles.onboardingTitle}>{title}</h1>
          {subtitle && <p className={styles.onboardingSubtitle}>{subtitle}</p>}
        </div>

        {/* Step 0: name, currency, rate */}
        {step === 0 && (
          <div className={styles.onboardingSingle}>
            {myInvites.length > 0 && (
              <>
                <MyInvites invites={myInvites} onJoined={fetchSession} />
                <div className={styles.onboardingDivider}>
                  <span>or create your own workspace</span>
                </div>
              </>
            )}

            <div className={styles.onboardingCard}>
              <form onSubmit={handleContinue} className={styles.onboardingForm} noValidate>
                <div className={styles.onboardingField}>
                  <label htmlFor="onboarding-workspace-name" className={styles.settingsLabel}>
                    Company name
                  </label>
                  <input
                    id="onboarding-workspace-name"
                    type="text"
                    className={styles.onboardingInput}
                    placeholder="e.g. Mekong Coffee"
                    value={name}
                    maxLength={200}
                    onChange={(e) => {
                      setName(e.target.value);
                      if (error) setError('');
                    }}
                    autoFocus={isAnother || myInvites.length === 0}
                  />
                </div>

                <div className={styles.onboardingRow}>
                  <fieldset className={styles.onboardingField} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
                    <legend className={styles.settingsLabel}>Main currency</legend>
                    <div className={styles.onboardingSegment} role="radiogroup">
                      {(['KHR', 'USD'] as const).map((code) => (
                        <label
                          key={code}
                          className={`${styles.onboardingSegmentOption} ${currency === code ? styles.onboardingSegmentActive : ''}`}
                        >
                          <input
                            type="radio"
                            name="onboarding-currency"
                            value={code}
                            checked={currency === code}
                            onChange={() => setCurrency(code)}
                            className={styles.visuallyHiddenInput}
                          />
                          {code}
                        </label>
                      ))}
                    </div>
                  </fieldset>

                  <div className={styles.onboardingField}>
                    <label htmlFor="onboarding-rate" className={styles.settingsLabel}>
                      1 USD =
                    </label>
                    <div className={styles.onboardingRateWrap}>
                      <input
                        id="onboarding-rate"
                        type="number"
                        inputMode="decimal"
                        className={styles.onboardingInput}
                        value={rate}
                        min="1"
                        step="10"
                        onChange={(e) => {
                          setRate(e.target.value);
                          if (error) setError('');
                        }}
                      />
                      <span className={styles.onboardingRateUnit}>riel</span>
                    </div>
                  </div>
                </div>

                {errorBox}

                <p className={styles.onboardingHint}>
                  Categories, departments, and tax details can be changed anytime in Settings.
                </p>

                <button type="submit" className={styles.onboardingBtnPrimary}>
                  <span>Continue</span>
                  <ArrowRight size={16} />
                </button>
              </form>
            </div>

            {!isAnother && myInvites.length === 0 && (
              <p className={styles.onboardingSwitch}>
                Joining your company? Ask the owner to invite this email.
              </p>
            )}
          </div>
        )}

        {/* Step 1: invite team (optional), then create */}
        {step === 1 && (
          <div className={styles.onboardingSingle}>
            <div className={styles.onboardingCard}>
              <div className={styles.onboardingForm}>
                {inviteEmails.length > 0 && (
                  <div className={styles.wizardChipsContainer}>
                    {inviteEmails.map((email) => (
                      <div key={email} className={styles.wizardChip}>
                        <span>{email}</span>
                        <button
                          type="button"
                          className={styles.wizardChipRemove}
                          onClick={() => setInviteEmails(inviteEmails.filter((x) => x !== email))}
                          title={`Remove ${email}`}
                          aria-label={`Remove ${email}`}
                        >
                          <X size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className={styles.wizardAddChipRow}>
                  <input
                    type="email"
                    inputMode="email"
                    autoComplete="off"
                    aria-label="Email to invite"
                    className={styles.wizardAddChipInput}
                    placeholder="name@gmail.com"
                    value={inviteInput}
                    maxLength={254}
                    autoFocus
                    onChange={(e) => {
                      setInviteInput(e.target.value);
                      if (error) setError('');
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddInvite();
                      }
                    }}
                  />
                  <button type="button" className={styles.wizardAddChipBtn} onClick={handleAddInvite}>
                    <Plus size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                    Add
                  </button>
                </div>

                {errorBox}

                <button
                  type="button"
                  className={styles.onboardingBtnPrimary}
                  onClick={() => handleLaunch(false)}
                  disabled={isCreating || (inviteEmails.length === 0 && !inviteInput.trim())}
                >
                  <span>{isCreating ? 'Setting up…' : 'Send invites & start'}</span>
                  {!isCreating && <ArrowRight size={16} />}
                </button>

                <div className={styles.onboardingStepFooter}>
                  <button
                    type="button"
                    className={styles.wizardSkipBtn}
                    onClick={() => {
                      setError('');
                      setStep(0);
                    }}
                    disabled={isCreating}
                  >
                    <ChevronLeft size={14} style={{ display: 'inline', verticalAlign: 'middle' }} /> Back
                  </button>
                  <button
                    type="button"
                    className={styles.wizardSkipBtn}
                    onClick={() => handleLaunch(true)}
                    disabled={isCreating}
                  >
                    Skip for now
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 2: only shown when an invite didn't go out */}
        {step === 2 && (
          <div className={styles.onboardingSingle}>
            <div className={styles.onboardingCard}>
              <div className={styles.onboardingForm}>
                <p className={styles.onboardingHint} style={{ margin: 0 }}>
                  <b>{name}</b> is set up, but some invites didn&apos;t go out. You can retry them from the Team page.
                </p>
                <ul className={styles.onboardingResultList}>
                  {inviteResults.map((r) => (
                    <li key={r.email} className={styles.onboardingResultItem}>
                      <span className={r.ok ? styles.onboardingResultOk : styles.onboardingResultFail}>
                        {r.ok ? <Check size={14} /> : <X size={14} />}
                      </span>
                      <span className={styles.onboardingResultEmail}>{r.email}</span>
                      <span className={styles.onboardingResultMsg}>{r.message}</span>
                    </li>
                  ))}
                </ul>
                <button type="button" className={styles.onboardingBtnPrimary} onClick={() => finish()}>
                  <span>Go to dashboard</span>
                  <ArrowRight size={16} />
                </button>
              </div>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: '8px' }}>
          {isAnother ? (
            <Link href="/home" className={styles.onboardingFooterLink}>
              Back to dashboard
            </Link>
          ) : (
            <button type="button" onClick={handleLogout} className={styles.onboardingFooterLink}>
              Sign out ({currentUser.email})
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default OnboardingWizard;
