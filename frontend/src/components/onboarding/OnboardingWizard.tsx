'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Rocket,
  Mail,
} from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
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

export function OnboardingWizard() {
  const { currentUser, fetchSession, handleLogout } = useWorkspace();

  const [creationStep, setCreationStep] = useState<number>(0);
  const [newWorkspaceName, setNewWorkspaceName] = useState<string>('');
  const [newWorkspaceCurrency, setNewWorkspaceCurrency] = useState<'KHR' | 'USD'>('KHR');
  const [newWorkspaceRate, setNewWorkspaceRate] = useState<number>(4100);
  const [wizardCategories, setWizardCategories] = useState<string[]>([
    'Meals & Dining',
    'Transport & Fuel',
    'Office Supplies',
    'Utilities & Telecom',
    'Lodging & Travel',
    'Equipment & IT',
  ]);
  const [wizardCategoryInput, setWizardCategoryInput] = useState<string>('');
  const [wizardDepartments, setWizardDepartments] = useState<string[]>([
    'Administration',
    'Operations',
    'Sales & Marketing',
    'Finance & Accounting',
    'Engineering / IT',
  ]);
  const [wizardDeptInput, setWizardDeptInput] = useState<string>('');
  const [isCreatingWs, setIsCreatingWs] = useState<boolean>(false);
  const [myInvites, setMyInvites] = useState<MyInvite[]>([]);

  // Show any pending invites for this Google email above the "create" form.
  useEffect(() => {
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
  }, []);

  const handleProceedToWizard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newWorkspaceName.trim()) {
      alert('Please enter your company or workspace name.');
      return;
    }
    setCreationStep(1);
  };

  const handleWizardAddCategory = () => {
    const trimmed = wizardCategoryInput.trim();
    if (trimmed && !wizardCategories.includes(trimmed)) {
      setWizardCategories([...wizardCategories, trimmed]);
      setWizardCategoryInput('');
    }
  };

  const handleWizardRemoveCategory = (catToRemove: string) => {
    setWizardCategories(wizardCategories.filter((c) => c !== catToRemove));
  };

  const handleWizardAddDepartment = () => {
    const trimmed = wizardDeptInput.trim();
    if (trimmed && !wizardDepartments.includes(trimmed)) {
      setWizardDepartments([...wizardDepartments, trimmed]);
      setWizardDeptInput('');
    }
  };

  const handleWizardRemoveDepartment = (deptToRemove: string) => {
    setWizardDepartments(wizardDepartments.filter((d) => d !== deptToRemove));
  };

  const handleCreateWorkspace = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!newWorkspaceName.trim()) return;
    setIsCreatingWs(true);
    try {
      const res = await fetch('/api/workspace/create', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newWorkspaceName.trim(),
          baseCurrency: newWorkspaceCurrency,
          exchangeRate: newWorkspaceRate,
          departments: wizardDepartments,
          categories: wizardCategories,
        }),
      });
      const data = await res.json();
      if (data.success && data.workspace) {
        await fetchSession();
      } else {
        alert(data.error || 'Failed to create workspace');
      }
    } catch (err: any) {
      alert('Error creating workspace: ' + err.message);
    } finally {
      setIsCreatingWs(false);
    }
  };

  if (!currentUser) return null;

  return (
    <div className={styles.onboardingContainer}>
      <div className={styles.onboardingShell}>
        <div className={styles.onboardingHeader}>
          <div className={styles.logoBox} style={{ width: '56px', height: '56px' }}>
            <ReceiptIcon size={40} />
          </div>
          <div className={styles.onboardingWelcome}>
            <span>Welcome, {currentUser.name}!</span>
          </div>
          <h1 className={styles.onboardingTitle}>
            {creationStep !== 0
              ? 'Set up your workspace'
              : myInvites.length > 0
                ? 'Join your team'
                : 'Create your workspace'}
          </h1>
          {creationStep === 0 && (
            <p className={styles.onboardingSubtitle}>
              {myInvites.length > 0
                ? 'You have an invite waiting. Join it, or create a separate workspace below.'
                : 'A workspace holds your company’s receipts, approvals, and reports. You can invite your team afterwards.'}
            </p>
          )}
        </div>

        {creationStep === 0 && (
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
              <form onSubmit={handleProceedToWizard} className={styles.onboardingForm}>
                <div className={styles.onboardingField}>
                  <label htmlFor="onboarding-workspace-name" className={styles.settingsLabel}>
                    Company / Workspace Name
                  </label>
                  <input
                    id="onboarding-workspace-name"
                    type="text"
                    required
                    className={styles.onboardingInput}
                    placeholder="e.g. Phnom Penh Trading Co., Ltd."
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    autoFocus={myInvites.length === 0}
                  />
                </div>

                <p className={styles.onboardingHint}>
                  Next, you&apos;ll set your reporting currency, exchange rate, and team departments in a quick 2-step setup.
                </p>

                <button type="submit" className={styles.onboardingBtnPrimary}>
                  <span>Continue to setup</span>
                  <ArrowRight size={16} />
                </button>
              </form>
            </div>

            {myInvites.length === 0 && (
              <p className={styles.onboardingSwitch}>
                Joining your company? Ask the owner to invite <b>{currentUser.email}</b>.{' '}
                Signed in with the wrong account?{' '}
                <button type="button" className={styles.onboardingSwitchLink} onClick={handleLogout}>
                  Switch account
                </button>
              </p>
            )}
          </div>
        )}

        {/* Wizard Step 1: Currency & Exchange Rate */}
        {creationStep === 1 && (
          <div className={styles.wizardCard}>
            <div className={styles.wizardHeaderRow}>
              <div className={styles.wizardCompanyBadge}>
                <Building2 size={14} />
                <span>{newWorkspaceName}</span>
              </div>
              <div className={styles.wizardStepIndicator}>
                <span className={styles.wizardStepBadge}>1</span>
                <span>Step 1 of 2: Currency &amp; Rate</span>
              </div>
            </div>

            <div>
              <h2 className={styles.wizardStepTitle}>Primary Base Currency &amp; Exchange Rate</h2>
              <p className={styles.wizardStepDesc}>
                Select the primary reporting currency for <b>{newWorkspaceName}</b> and configure the conversion rate for automated USD/KHR receipt reconciliation.
              </p>
            </div>

            <div>
              <label className={styles.settingsLabel} style={{ marginBottom: '8px', display: 'block' }}>Primary Base Reporting Currency</label>
              <div className={styles.wizardCurrencyGrid}>
                <div
                  className={`${styles.wizardCurrencyCard} ${newWorkspaceCurrency === 'KHR' ? styles.wizardCurrencyCardActive : ''}`}
                  onClick={() => setNewWorkspaceCurrency('KHR')}
                >
                  <div className={styles.wizardCurrencyHeader}>
                    <div className={styles.wizardCurrencySymbol}>៛</div>
                    <input
                      type="radio"
                      checked={newWorkspaceCurrency === 'KHR'}
                      onChange={() => setNewWorkspaceCurrency('KHR')}
                      style={{ accentColor: '#7A222B' }}
                    />
                  </div>
                  <div className={styles.wizardCurrencyTitle}>Khmer Riel (KHR)</div>
                  <div className={styles.wizardCurrencyDesc}>
                    Cambodia standard reporting currency compliant with NBC &amp; GDT tax ledger rules.
                  </div>
                </div>

                <div
                  className={`${styles.wizardCurrencyCard} ${newWorkspaceCurrency === 'USD' ? styles.wizardCurrencyCardActive : ''}`}
                  onClick={() => setNewWorkspaceCurrency('USD')}
                >
                  <div className={styles.wizardCurrencyHeader}>
                    <div className={styles.wizardCurrencySymbol}>$</div>
                    <input
                      type="radio"
                      checked={newWorkspaceCurrency === 'USD'}
                      onChange={() => setNewWorkspaceCurrency('USD')}
                      style={{ accentColor: '#7A222B' }}
                    />
                  </div>
                  <div className={styles.wizardCurrencyTitle}>US Dollar (USD)</div>
                  <div className={styles.wizardCurrencyDesc}>
                    Master book tracked in US Dollars. Khmer Riel cash expenses convert at the active rate.
                  </div>
                </div>
              </div>
            </div>

            <div className={styles.wizardRateBox}>
              <div className={styles.wizardRateRow}>
                <div>
                  <div className={styles.wizardRateLabel}>Active Conversion Rate</div>
                  <div style={{ fontSize: '12px', color: '#8C8075' }}>1 US Dollar = Riel equivalent</div>
                </div>
                <div className={styles.wizardRateInputWrap}>
                  <input
                    type="number"
                    className={styles.wizardRateInput}
                    value={newWorkspaceRate}
                    onChange={(e) => setNewWorkspaceRate(Math.max(1, parseFloat(e.target.value) || 4100))}
                    min="1"
                    step="10"
                  />
                  <span style={{ fontWeight: 800, color: '#7A222B' }}>៛</span>
                </div>
              </div>
            </div>

            <div className={styles.wizardNavRow}>
              <button
                type="button"
                className={styles.wizardBackBtn}
                onClick={() => setCreationStep(0)}
              >
                <ChevronLeft size={16} /> Back
              </button>
              <button
                type="button"
                className={styles.wizardNextBtn}
                onClick={() => setCreationStep(2)}
              >
                Next: Categories &amp; Depts <ChevronRight size={16} />
              </button>
            </div>
          </div>
        )}

        {/* Wizard Step 2: Categories & Departments */}
        {creationStep === 2 && (
          <div className={styles.wizardCard}>
            <div className={styles.wizardHeaderRow}>
              <div className={styles.wizardCompanyBadge}>
                <Building2 size={14} />
                <span>{newWorkspaceName}</span>
              </div>
              <div className={styles.wizardStepIndicator}>
                <span className={styles.wizardStepBadge}>2</span>
                <span>Step 2 of 2: Categories &amp; Depts</span>
              </div>
            </div>

            <div>
              <h2 className={styles.wizardStepTitle}>Expense Categories &amp; Departments</h2>
              <p className={styles.wizardStepDesc}>
                Customize the categories and departments your team can select when filing expense receipts. You can add or remove items now, and adjust them anytime in Settings.
              </p>
            </div>

            <div className={styles.wizardChipSection}>
              <div className={styles.wizardSectionHeading}>
                <span>Expense Categories ({wizardCategories.length})</span>
                <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  Tap <X size={11} style={{ display: 'inline' }} /> to remove
                </span>
              </div>

              <div className={styles.wizardChipsContainer}>
                {wizardCategories.map((cat) => (
                  <div key={cat} className={styles.wizardChip}>
                    <span>{cat}</span>
                    <button
                      type="button"
                      className={styles.wizardChipRemove}
                      onClick={() => handleWizardRemoveCategory(cat)}
                      title={`Remove ${cat}`}
                      aria-label={`Remove ${cat}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className={styles.wizardAddChipRow}>
                <input
                  type="text"
                  className={styles.wizardAddChipInput}
                  placeholder="Add category (e.g. Client Entertainment, Marketing)..."
                  value={wizardCategoryInput}
                  onChange={(e) => setWizardCategoryInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleWizardAddCategory();
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.wizardAddChipBtn}
                  onClick={handleWizardAddCategory}
                >
                  <Plus size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                  Add
                </button>
              </div>
            </div>

            <div className={styles.wizardChipSection}>
              <div className={styles.wizardSectionHeading}>
                <span>Company Departments ({wizardDepartments.length})</span>
                <span style={{ fontSize: '11px', color: '#8C8075', fontWeight: 500, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                  Tap <X size={11} style={{ display: 'inline' }} /> to remove
                </span>
              </div>

              <div className={styles.wizardChipsContainer}>
                {wizardDepartments.map((dept) => (
                  <div key={dept} className={styles.wizardChip}>
                    <span>{dept}</span>
                    <button
                      type="button"
                      className={styles.wizardChipRemove}
                      onClick={() => handleWizardRemoveDepartment(dept)}
                      title={`Remove ${dept}`}
                      aria-label={`Remove ${dept}`}
                    >
                      <X size={12} />
                    </button>
                  </div>
                ))}
              </div>

              <div className={styles.wizardAddChipRow}>
                <input
                  type="text"
                  className={styles.wizardAddChipInput}
                  placeholder="Add department (e.g. Logistics, Customer Support)..."
                  value={wizardDeptInput}
                  onChange={(e) => setWizardDeptInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleWizardAddDepartment();
                    }
                  }}
                />
                <button
                  type="button"
                  className={styles.wizardAddChipBtn}
                  onClick={handleWizardAddDepartment}
                >
                  <Plus size={14} style={{ display: 'inline', verticalAlign: 'middle', marginRight: 4 }} />
                  Add
                </button>
              </div>
            </div>

            <div className={styles.wizardNavRow}>
              <button
                type="button"
                className={styles.wizardBackBtn}
                onClick={() => setCreationStep(1)}
                disabled={isCreatingWs}
              >
                <ChevronLeft size={16} /> Back
              </button>
              <button
                type="button"
                className={styles.wizardNextBtn}
                onClick={() => handleCreateWorkspace()}
                disabled={isCreatingWs || wizardCategories.length === 0 || wizardDepartments.length === 0}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}
              >
                {isCreatingWs ? (
                  'Creating Workspace...'
                ) : (
                  <>
                    <Rocket size={16} />
                    <span>Complete &amp; Launch Workspace</span>
                  </>
                )}
              </button>
            </div>
          </div>
        )}

        <div style={{ textAlign: 'center', marginTop: '8px' }}>
          <button
            type="button"
            onClick={handleLogout}
            style={{ background: 'none', border: 'none', color: '#8C8075', fontSize: '13px', cursor: 'pointer', textDecoration: 'underline' }}
          >
            Sign out ({currentUser.email})
          </button>
        </div>
      </div>
    </div>
  );
}

export default OnboardingWizard;

