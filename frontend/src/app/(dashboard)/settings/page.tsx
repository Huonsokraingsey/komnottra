'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  Tag,
  FolderTree,
  Save,
  Plus,
  X,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import ExchangeRateControl from '@/components/ExchangeRateControl';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { TRANSLATIONS } from '@/types';
import type { WorkspaceSettings } from '@/types';
import { useUpdateWorkspace } from '@/hooks/useWorkspaceSettings';
import { PlanUsageCard } from '@/components/PlanUsageCard';
import { DeleteWorkspaceCard } from '@/components/settings/DeleteWorkspaceCard';
import { LeaveWorkspaceCard } from '@/components/settings/LeaveWorkspaceCard';
import { VatRefundBasisField } from '@/components/settings/VatRefundBasisField';
import { usePlanUsage } from '@/lib/usePlanUsage';
import styles from '@/styles/dashboard.module.css';

const t = TRANSLATIONS.en;

export default function SettingsPage() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();
  const { setSettingsNotice } = useUI();

  // Owners manage settings, except in a locked workspace (view and export only).
  const canManage = currentUser?.role === 'OWNER' && !currentUser?.workspaceLocked;
  const { usage } = usePlanUsage();
  const [newCategoryInput, setNewCategoryInput] = useState<string>('');
  const [newDeptInput, setNewDeptInput] = useState<string>('');
  // Shown under the category / department box (instead of a browser pop-up).
  const [categoryError, setCategoryError] = useState<string>('');
  const [deptError, setDeptError] = useState<string>('');
  const updateWorkspace = useUpdateWorkspace();
  const isSavingSettings = updateWorkspace.isPending;

  // Edits go into a local draft, so background refreshes never wipe unsaved typing.
  // The draft follows the saved settings until the owner starts editing.
  const [draft, setDraft] = useState<WorkspaceSettings>(workspaceSettings);
  const [isDirty, setIsDirty] = useState<boolean>(false);
  useEffect(() => {
    if (!isDirty) setDraft(workspaceSettings);
  }, [workspaceSettings, isDirty]);

  const edit = (changes: Partial<WorkspaceSettings>) => {
    setDraft((prev) => ({ ...prev, ...changes }));
    setIsDirty(true);
  };

  const handleToggleBaseCurrency = async (curr: 'KHR' | 'USD') => {
    if (!canManage) {
      setSettingsNotice('Only the workspace owner can change the reporting currency.', 'error');
      return;
    }
    // Saved straight away (not part of the draft); the draft shows it too.
    setDraft((prev) => ({ ...prev, baseCurrency: curr }));
    try {
      await updateWorkspace.mutateAsync({ baseCurrency: curr });
      setSettingsNotice(`Master reporting currency set to ${curr}.`);
    } catch (err: any) {
      // Put back the saved currency (the cache has already been rolled back).
      setDraft((prev) => ({ ...prev, baseCurrency: workspaceSettings.baseCurrency }));
      setSettingsNotice(err.message || 'Failed to update the currency.', 'error');
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    if (draft.expenseCodes.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      setCategoryError(`"${trimmed}" is already in the list.`);
      return;
    }
    const updated = [...draft.expenseCodes, trimmed];
    edit({ expenseCodes: updated });
    setNewCategoryInput('');
    setCategoryError('');
  };

  const handleRemoveCategory = (catToRemove: string) => {
    if (draft.expenseCodes.length <= 1) {
      setCategoryError('Keep at least one category: the AI needs one to tag receipts.');
      return;
    }
    setCategoryError('');
    const updated = draft.expenseCodes.filter((c) => c !== catToRemove);
    edit({ expenseCodes: updated });
  };

  const handleAddDepartment = () => {
    const trimmed = newDeptInput.trim();
    if (!trimmed) return;
    if (draft.departments.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      setDeptError(`"${trimmed}" is already in the list.`);
      return;
    }
    const updated = [...draft.departments, trimmed];
    edit({ departments: updated });
    setNewDeptInput('');
    setDeptError('');
  };

  const handleRemoveDepartment = (deptToRemove: string) => {
    if (draft.departments.length <= 1) {
      setDeptError('Keep at least one department.');
      return;
    }
    setDeptError('');
    const updated = draft.departments.filter((d) => d !== deptToRemove);
    edit({ departments: updated });
  };

  const handleSaveSettings = async () => {
    if (!canManage) {
      setSettingsNotice('Only the workspace owner can change these settings.', 'error');
      return;
    }
    try {
      // The rate is saved by its own control, straight away: not part of this save.
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { exchangeRate, rateMode, nbcRate, ...changes } = draft;
      await updateWorkspace.mutateAsync(changes);
      setIsDirty(false);
      setSettingsNotice('Workspace policies and settings successfully updated!');
    } catch (err: any) {
      setSettingsNotice(err.message || 'Failed to save settings.', 'error');
    }
  };

  return (
    <div className={styles.pageStack}>
      {/* Title */}
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>{t.settings}</h1>
          <p className={styles.pageSubtitle}>
            Your company profile, currency, and the categories and departments the AI uses to tag receipts.
          </p>
        </div>
      </div>

      <PlanUsageCard usage={usage} />

      {/* 1. Company Profile */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={styles.sectionIcon}>
              <Building2 size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Company Profile</h2>
              <div className={styles.sectionDesc}>Name, tax details and currency used on your reports</div>
            </div>
          </div>
          {!canManage && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.fieldGrid}>
          <div>
            <label htmlFor="settings-name" className={styles.formLabel}>Company / Organization Name</label>
            <input
              id="settings-name"
              className={styles.formInput}
              value={draft.name}
              onChange={(e) => edit({ name: e.target.value })}
              disabled={!canManage}
            />
          </div>

          <div>
            <label htmlFor="settings-name-km" className={styles.formLabel}>Company Name in Khmer</label>
            <input
              id="settings-name-km"
              className={styles.formInput}
              value={draft.nameKm || ''}
              onChange={(e) => edit({ nameKm: e.target.value })}
              placeholder="ឈ្មោះក្រុមហ៊ុន"
              maxLength={200}
              disabled={!canManage}
            />
            <span className={styles.fieldHint}>Printed on GDT reports. If empty, the English name is used.</span>
          </div>

          <div>
            <label htmlFor="settings-tin" className={styles.formLabel}>Tax ID (TIN)</label>
            <input
              id="settings-tin"
              className={styles.formInput}
              value={draft.companyTin || ''}
              onChange={(e) => edit({ companyTin: e.target.value })}
              placeholder="e.g. K001-901234567"
              maxLength={50}
              disabled={!canManage}
            />
          </div>

          <VatRefundBasisField
            value={workspaceSettings.vatRefundBasis}
            canEdit={canManage}
            onNotice={setSettingsNotice}
          />

          <div className={styles.fieldFull}>
            <label htmlFor="settings-address" className={styles.formLabel}>Company Address</label>
            <input
              id="settings-address"
              className={styles.formInput}
              value={draft.companyAddress || ''}
              onChange={(e) => edit({ companyAddress: e.target.value })}
              placeholder="As registered with the GDT"
              maxLength={500}
              disabled={!canManage}
            />
          </div>

          <div>
            <span className={styles.formLabel}>Primary Reporting Currency</span>
            <div className={styles.currencyToggle} role="group" aria-label="Primary reporting currency" style={{ width: 'fit-content' }}>
              <button
                type="button"
                className={`${styles.currencyToggleBtn} ${draft.baseCurrency === 'KHR' ? styles.currencyToggleBtnActive : ''}`}
                aria-pressed={draft.baseCurrency === 'KHR'}
                onClick={() => handleToggleBaseCurrency('KHR')}
              >
                ៛ Khmer Riel
              </button>
              <button
                type="button"
                className={`${styles.currencyToggleBtn} ${draft.baseCurrency === 'USD' ? styles.currencyToggleBtnActive : ''}`}
                aria-pressed={draft.baseCurrency === 'USD'}
                onClick={() => handleToggleBaseCurrency('USD')}
              >
                $ US Dollar
              </button>
            </div>
          </div>

          <div>
            <span className={styles.formLabel}>Exchange Rate (៛ per $1)</span>
            <ExchangeRateControl canEdit={canManage} onNotice={setSettingsNotice} />
            <span className={styles.fieldHint}>Used to convert amounts between Riel and USD. Saved straight away.</span>
          </div>
        </div>
      </section>

      {/* 2. Expense Categories */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={styles.sectionIcon}>
              <Tag size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Expense Categories</h2>
              <div className={styles.sectionDesc}>The AI tags each scanned receipt with one of these; they also group your reports</div>
            </div>
          </div>
          {!canManage && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.chipList}>
          {draft.expenseCodes.map((cat) => (
            <div key={cat} className={styles.chip}>
              <span>{cat}</span>
              {canManage && draft.expenseCodes.length > 1 && (
                <button
                  type="button"
                  className={styles.chipRemove}
                  title={`Remove ${cat}`}
                  aria-label={`Remove ${cat}`}
                  onClick={() => handleRemoveCategory(cat)}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {canManage ? (
          <form
            className={styles.addRow}
            onSubmit={(e) => {
              e.preventDefault();
              handleAddCategory();
            }}
          >
            <input
              type="text"
              className={styles.formInput}
              placeholder="New category (e.g. Travel, Software)"
              aria-label="New category"
              value={newCategoryInput}
              onChange={(e) => {
                setNewCategoryInput(e.target.value);
                setCategoryError('');
              }}
              aria-invalid={!!categoryError}
              aria-describedby={categoryError ? 'category-error' : undefined}
            />
            <button type="submit" className={styles.btnSecondary}>
              <Plus size={15} /> Add
            </button>
          </form>
        ) : (
          <div className={styles.mutedNote}>Only the workspace owner can add or remove expense categories.</div>
        )}
        {categoryError && (
          <p id="category-error" className={styles.fieldError} role="alert">
            {categoryError}
          </p>
        )}
      </section>

      {/* 3. Departments */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={styles.sectionIcon}>
              <FolderTree size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Departments</h2>
              <div className={styles.sectionDesc}>The AI assigns each scanned receipt to the closest department</div>
            </div>
          </div>
          {!canManage && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.chipList}>
          {draft.departments.map((dept) => (
            <div key={dept} className={styles.chip}>
              <span>{dept}</span>
              {canManage && draft.departments.length > 1 && (
                <button
                  type="button"
                  className={styles.chipRemove}
                  title={`Remove ${dept}`}
                  aria-label={`Remove ${dept}`}
                  onClick={() => handleRemoveDepartment(dept)}
                >
                  <X size={14} />
                </button>
              )}
            </div>
          ))}
        </div>

        {canManage ? (
          <form
            className={styles.addRow}
            onSubmit={(e) => {
              e.preventDefault();
              handleAddDepartment();
            }}
          >
            <input
              type="text"
              className={styles.formInput}
              placeholder="New department (e.g. Marketing, HQ)"
              aria-label="New department"
              value={newDeptInput}
              onChange={(e) => {
                setNewDeptInput(e.target.value);
                setDeptError('');
              }}
              aria-invalid={!!deptError}
              aria-describedby={deptError ? 'dept-error' : undefined}
            />
            <button type="submit" className={styles.btnSecondary}>
              <Plus size={15} /> Add
            </button>
          </form>
        ) : (
          <div className={styles.mutedNote}>Only the workspace owner can add or remove departments.</div>
        )}
        {deptError && (
          <p id="dept-error" className={styles.fieldError} role="alert">
            {deptError}
          </p>
        )}
      </section>

      {/* Only while there's something to save; stays in view at the bottom of the screen. */}
      {canManage && isDirty && (
        <div className={styles.saveBar} role="region" aria-label="Unsaved changes">
          <span className={styles.unsavedText}>Unsaved changes</span>
          <button
            type="button"
            className={styles.btnSecondary}
            onClick={() => {
              setIsDirty(false);
              setDraft(workspaceSettings);
            }}
            disabled={isSavingSettings}
          >
            Discard
          </button>
          <button type="button" className={styles.btnPrimary} onClick={handleSaveSettings} disabled={isSavingSettings}>
            <Save size={14} aria-hidden /> {isSavingSettings ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      )}

      {currentUser?.workspaceName &&
        (currentUser.isPlanOwner ? (
          <DeleteWorkspaceCard workspaceName={currentUser.workspaceName} />
        ) : (
          <LeaveWorkspaceCard workspaceName={currentUser.workspaceName} />
        ))}
    </div>
  );
}
