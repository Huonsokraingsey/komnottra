'use client';

import React, { useEffect, useState } from 'react';
import {
  Building2,
  Tag,
  FolderTree,
  FileSpreadsheet,
  Save,
  Plus,
  X,
  CheckCircle2,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useCurrentUser } from '@/hooks/useSession';
import { useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import { TRANSLATIONS } from '@/types';
import { CATEGORY_COLORS } from '@/types';
import type { WorkspaceSettings } from '@/types';
import { useUpdateWorkspace } from '@/hooks/useWorkspaceSettings';
import { PlanUsageCard } from '@/components/PlanUsageCard';
import { usePlanUsage } from '@/lib/usePlanUsage';
import styles from '@/styles/dashboard.module.css';

const t = TRANSLATIONS.en;

export default function SettingsPage() {
  const { currentUser } = useCurrentUser();
  const { workspaceSettings } = useWorkspaceInfo();
  const { settingsNotice, setSettingsNotice } = useUI();

  const isOwner = currentUser?.role === 'OWNER';
  const { usage } = usePlanUsage();
  const [newCategoryInput, setNewCategoryInput] = useState<string>('');
  const [newDeptInput, setNewDeptInput] = useState<string>('');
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
    if (!isOwner) {
      alert('Only Company Owners can change the base reporting currency.');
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
      setSettingsNotice(err.message || 'Failed to update the currency.');
    }
  };

  const handleAddCategory = () => {
    const trimmed = newCategoryInput.trim();
    if (!trimmed) return;
    if (draft.expenseCodes.some((c) => c.toLowerCase() === trimmed.toLowerCase())) {
      alert('Category already exists!');
      return;
    }
    const updated = [...draft.expenseCodes, trimmed];
    edit({ expenseCodes: updated });
    setNewCategoryInput('');
  };

  const handleRemoveCategory = (catToRemove: string) => {
    if (draft.expenseCodes.length <= 1) {
      alert('At least one expense category must remain.');
      return;
    }
    const updated = draft.expenseCodes.filter((c) => c !== catToRemove);
    edit({ expenseCodes: updated });
  };

  const handleAddDepartment = () => {
    const trimmed = newDeptInput.trim();
    if (!trimmed) return;
    if (draft.departments.some((d) => d.toLowerCase() === trimmed.toLowerCase())) {
      alert('Department already exists!');
      return;
    }
    const updated = [...draft.departments, trimmed];
    edit({ departments: updated });
    setNewDeptInput('');
  };

  const handleRemoveDepartment = (deptToRemove: string) => {
    if (draft.departments.length <= 1) {
      alert('At least one company department must remain.');
      return;
    }
    const updated = draft.departments.filter((d) => d !== deptToRemove);
    edit({ departments: updated });
  };

  const handleSaveSettings = async () => {
    if (!isOwner) {
      alert('Only Workspace Owners can edit workspace policies.');
      return;
    }
    try {
      await updateWorkspace.mutateAsync(draft);
      setIsDirty(false);
      setSettingsNotice('Workspace policies and settings successfully updated!');
    } catch (err: any) {
      alert(err.message || 'Failed to save settings');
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
        {settingsNotice && (
          <div className={styles.noticeSuccess} role="status">
            <CheckCircle2 size={16} /> {settingsNotice}
          </div>
        )}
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
          {!isOwner && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.fieldGrid}>
          <div>
            <label htmlFor="settings-name" className={styles.formLabel}>Company / Organization Name</label>
            <input
              id="settings-name"
              className={styles.formInput}
              value={draft.name}
              onChange={(e) => edit({ name: e.target.value })}
              disabled={!isOwner}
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
              disabled={!isOwner}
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
              disabled={!isOwner}
            />
          </div>

          <div className={styles.fieldFull}>
            <label htmlFor="settings-address" className={styles.formLabel}>Company Address</label>
            <input
              id="settings-address"
              className={styles.formInput}
              value={draft.companyAddress || ''}
              onChange={(e) => edit({ companyAddress: e.target.value })}
              placeholder="As registered with the GDT"
              maxLength={500}
              disabled={!isOwner}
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
            <label htmlFor="settings-rate" className={styles.formLabel}>Exchange Rate (៛ per $1)</label>
            <input
              id="settings-rate"
              type="number"
              className={styles.formInput}
              value={draft.exchangeRate}
              onChange={(e) => {
                const val = parseFloat(e.target.value) || 0;
                edit({ exchangeRate: val });
              }}
              disabled={!isOwner}
            />
            <span className={styles.fieldHint}>Used to convert amounts between Riel and USD.</span>
          </div>
        </div>
      </section>

      {/* 2. Expense Categories */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={`${styles.sectionIcon} ${styles.sectionIconGold}`}>
              <Tag size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Company Expense Categories</h2>
              <div className={styles.sectionDesc}>Used by the AI to tag scanned receipts, and in your reports</div>
            </div>
          </div>
          {!isOwner && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.chipList}>
          {draft.expenseCodes.map((cat, idx) => (
            <div key={cat} className={styles.chip}>
              <span className={styles.chipDot} style={{ background: CATEGORY_COLORS[idx % CATEGORY_COLORS.length] }} />
              <span>{cat}</span>
              {isOwner && draft.expenseCodes.length > 1 && (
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

        {isOwner ? (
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
              onChange={(e) => setNewCategoryInput(e.target.value)}
            />
            <button type="submit" className={styles.btnPrimary}>
              <Plus size={15} /> Add
            </button>
          </form>
        ) : (
          <div className={styles.mutedNote}>Only the workspace owner can add or remove expense categories.</div>
        )}
      </section>

      {/* 3. Departments */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={`${styles.sectionIcon} ${styles.sectionIconTeal}`}>
              <FolderTree size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Departments &amp; Cost Centers</h2>
              <div className={styles.sectionDesc}>The AI routes each scanned receipt to the most relevant department</div>
            </div>
          </div>
          {!isOwner && <span className={styles.softBadge}>Owner managed</span>}
        </div>

        <div className={styles.chipList}>
          {draft.departments.map((dept) => (
            <div key={dept} className={`${styles.chip} ${styles.chipTeal}`}>
              <span>{dept}</span>
              {isOwner && draft.departments.length > 1 && (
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

        {isOwner ? (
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
              onChange={(e) => setNewDeptInput(e.target.value)}
            />
            <button type="submit" className={styles.btnTeal}>
              <Plus size={15} /> Add
            </button>
          </form>
        ) : (
          <div className={styles.mutedNote}>Only the workspace owner can add or remove departments.</div>
        )}
      </section>

      {/* 4. Excel export columns */}
      <section className={styles.sectionCard}>
        <div className={styles.sectionHead}>
          <div className={styles.sectionHeadMain}>
            <div className={styles.sectionIcon}>
              <FileSpreadsheet size={18} />
            </div>
            <div>
              <h2 className={styles.sectionTitle}>Excel Export Columns</h2>
              <div className={styles.sectionDesc}>Choose which columns appear in the exported Excel (.xlsx) ledger</div>
            </div>
          </div>
        </div>

        <div className={styles.toggleGrid}>
          {draft.columns.map((col, idx) => (
            <button
              key={col.id || idx}
              type="button"
              role="switch"
              aria-checked={col.isVisible}
              disabled={!isOwner}
              className={`${styles.toggleRow} ${col.isVisible ? styles.toggleRowOn : ''}`}
              onClick={() => {
                const newCols = [...draft.columns];
                newCols[idx] = { ...col, isVisible: !col.isVisible };
                edit({ columns: newCols });
              }}
            >
              <span className={styles.toggleLabel}>{col.label}</span>
              <span className={styles.switchTrack} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      {isOwner && (
        <div className={styles.saveBar}>
          {isDirty && (
            <>
              <span className={styles.unsavedText}>You have unsaved changes</span>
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
            </>
          )}
          <button type="button" className={styles.btnPrimary} onClick={handleSaveSettings} disabled={isSavingSettings}>
            <Save size={14} /> {isSavingSettings ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      )}
    </div>
  );
}
