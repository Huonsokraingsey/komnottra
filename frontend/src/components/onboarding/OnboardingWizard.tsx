'use client';

import React, { useState } from 'react';
import {
  Building2,
  Link as LinkIcon,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Plus,
  X,
  Rocket,
} from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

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
  const [joinInviteCode, setJoinInviteCode] = useState<string>('');
  const [isCreatingWs, setIsCreatingWs] = useState<boolean>(false);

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

  const handleJoinWorkspace = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinInviteCode.trim()) return;
    setIsCreatingWs(true);
    try {
      const res = await fetch('/api/workspace/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ inviteCode: joinInviteCode.trim() }),
      });
      const data = await res.json();
      if (data.success) {
        await fetchSession();
      } else {
        alert(data.error || 'Invalid invite code');
      }
    } catch (err: any) {
      alert('Error joining workspace: ' + err.message);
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
          <h1 className={styles.onboardingTitle}>Setup Your Workspace</h1>
        </div>

        {creationStep === 0 && (
          <div className={styles.onboardingGrid}>
            {/* Option 1: Create New Workspace */}
            <div className={styles.onboardingCard}>
              <div className={styles.onboardingCardIcon}>
                <Building2 size={24} color="#7A222B" />
              </div>
              <div>
                <div className={styles.onboardingCardTitle}>Create New Workspace</div>
                <div className={styles.onboardingCardDesc}>
                  Start an organization workspace for your company.
                </div>
              </div>

              <form onSubmit={handleProceedToWizard} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '8px' }}>
                <div>
                  <label className={styles.settingsLabel}>Company / Workspace Name</label>
                  <input
                    type="text"
                    required
                    className={styles.warmInput}
                    placeholder="e.g. Phnom Penh Trading Co., Ltd."
                    value={newWorkspaceName}
                    onChange={(e) => setNewWorkspaceName(e.target.value)}
                    autoFocus
                  />
                </div>

                <div style={{ flex: 1, minHeight: '44px' }}>
                  <span style={{ fontSize: '12px', color: '#8C8075' }}>
                    Next, you will configure your primary reporting currency, exchange rate, and team departments in a quick 2-step setup wizard.
                  </span>
                </div>

                <button
                  type="submit"
                  className={styles.btnApproveReport}
                  style={{ width: '100%', marginTop: '6px', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px' }}
                >
                  <span>Continue to Setup</span>
                  <ArrowRight size={16} />
                </button>
              </form>
            </div>

            {/* Option 2: Join with Invite Code */}
            <div className={styles.onboardingCard}>
              <div className={styles.onboardingCardIcon}>
                <LinkIcon size={24} color="#7A222B" />
              </div>
              <div>
                <div className={styles.onboardingCardTitle}>Join Existing Workspace</div>
                <div className={styles.onboardingCardDesc}>
                  Received a team invite code (e.g. <code>KOM-1234</code>) from your finance manager or company owner? Enter it below to join.
                </div>
              </div>

              <form onSubmit={handleJoinWorkspace} style={{ display: 'flex', flexDirection: 'column', gap: '14px', marginTop: '8px' }}>
                <div>
                  <label className={styles.settingsLabel}>Workspace Invite Code</label>
                  <input
                    type="text"
                    required
                    className={styles.warmInput}
                    placeholder="e.g. KOM-1234"
                    value={joinInviteCode}
                    onChange={(e) => setJoinInviteCode(e.target.value.toUpperCase())}
                  />
                </div>

                <div style={{ flex: 1, minHeight: '44px' }}>
                  <span style={{ fontSize: '12px', color: '#8C8075' }}>
                    Once joined, you can scan receipts on mobile/desktop and submit claims directly to your team&apos;s ledger.
                  </span>
                </div>

                <button
                  type="submit"
                  className={styles.btnOutlineWarm}
                  style={{ width: '100%', padding: '12px', borderRadius: '12px', fontWeight: 700, borderColor: '#7A222B', color: '#7A222B', cursor: 'pointer', marginTop: '6px' }}
                  disabled={isCreatingWs}
                >
                  {isCreatingWs ? 'Joining...' : 'Join Company Team'}
                </button>
              </form>
            </div>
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

