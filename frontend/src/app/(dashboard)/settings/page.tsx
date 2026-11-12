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
import styles from '@/app/page.module.css';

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
    <div className={styles.settingsContainer}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
            WORKSPACE &amp; POLICIES
          </div>
          <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916' }}>
            {t.settings}
          </h2>
        </div>
        {settingsNotice && (
          <div style={{ background: '#E6F4EA', color: '#137333', padding: '8px 16px', borderRadius: '12px', fontWeight: 700, fontSize: '13px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <CheckCircle2 size={16} /> {settingsNotice}
          </div>
        )}
      </div>

      <PlanUsageCard usage={usage} />

      {/* Card 1: Company Profile */}
      <div className={styles.settingsCard}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Building2 size={18} /> Company &amp; Workspace Profile
            </div>
            <div className={styles.settingsCardDesc}>
              Manage your company name and workspace preferences.
            </div>
          </div>
        </div>

        <div className={styles.settingsFormGrid}>
          <div className={styles.settingsFormGroup}>
            <label className={styles.settingsLabel}>Company / Organization Name</label>
            <input
              className={styles.warmInput}
              value={draft.name}
              onChange={(e) => edit({ name: e.target.value })}
              disabled={!isOwner}
            />
          </div>

          <div className={styles.settingsFormGroup}>
            <label className={styles.settingsLabel}>Company Name in Khmer</label>
            <input
              className={styles.warmInput}
              value={draft.nameKm || ''}
              onChange={(e) => edit({ nameKm: e.target.value })}
              placeholder="ឈ្មោះក្រុមហ៊ុន"
              maxLength={200}
              disabled={!isOwner}
            />
            <span style={{ fontSize: '11px', color: '#8C8075' }}>
              Printed on GDT reports. If empty, the English name is used.
            </span>
          </div>

          <div className={styles.settingsFormGroup}>
            <label className={styles.settingsLabel}>Tax ID (TIN)</label>
            <input
              className={styles.warmInput}
              value={draft.companyTin || ''}
              onChange={(e) => edit({ companyTin: e.target.value })}
              placeholder="e.g. K001-901234567"
              maxLength={50}
              disabled={!isOwner}
            />
          </div>

          <div className={styles.settingsFormGroup} style={{ gridColumn: '1 / -1' }}>
            <label className={styles.settingsLabel}>Company Address</label>
            <input
              className={styles.warmInput}
              value={draft.companyAddress || ''}
              onChange={(e) => edit({ companyAddress: e.target.value })}
              placeholder="As registered with the GDT"
              maxLength={500}
              disabled={!isOwner}
            />
          </div>

          <div className={styles.settingsFormGroup}>
            <label className={styles.settingsLabel}>Primary Reporting Currency</label>
            <div className={styles.segmentedToggle} style={{ width: '100%', height: '42px' }}>
              <button
                type="button"
                className={`${styles.segmentBtn} ${draft.baseCurrency === 'KHR' ? styles.segmentBtnActive : ''}`}
                onClick={() => handleToggleBaseCurrency('KHR')}
              >
                <span className={styles.currBadgeIcon}>៛</span>
                <span>KHR (៛ Riel)</span>
              </button>
              <button
                type="button"
                className={`${styles.segmentBtn} ${draft.baseCurrency === 'USD' ? styles.segmentBtnActive : ''}`}
                onClick={() => handleToggleBaseCurrency('USD')}
              >
                <span className={styles.currBadgeIcon}>$</span>
                <span>USD ($ Dollar)</span>
              </button>
            </div>
          </div>

          <div className={styles.settingsFormGroup}>
            <label className={styles.settingsLabel}>Exchange Rate (៛ KHR per $1 USD)</label>
            <input
              type="number"
              className={styles.warmInput}
              value={draft.exchangeRate}
              onChange={(e) => {
                const val = parseFloat(e.target.value) || 0;
                edit({ exchangeRate: val });
              }}
              disabled={!isOwner}
            />
            <span style={{ fontSize: '11px', color: '#8C8075' }}>
              Rate used to convert amounts between Riel and USD (also editable directly in the top header).
            </span>
          </div>
        </div>
      </div>

      {/* Card 2: Expense Categories */}
      <div className={styles.settingsCard}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Tag size={18} /> Expense Categories &amp; AI Vision Classification
            </div>
            <div className={styles.settingsCardDesc}>
              Define company expense categories. Our Gemini AI Vision prompt dynamically injects these categories to classify your receipts accurately during scanning.
            </div>
          </div>
          {!isOwner && (
            <span style={{ fontSize: '12px', background: '#F1E9DC', color: '#6A5E55', padding: '4px 10px', borderRadius: '8px', fontWeight: 600 }}>
              Owner Managed
            </span>
          )}
        </div>

        <div className={styles.categoryChipsContainer}>
          {draft.expenseCodes.map((cat, idx) => {
            const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
            return (
              <div key={cat} className={styles.categoryChip}>
                <span className={styles.categoryChipDot} style={{ background: color }} />
                <span>{cat}</span>
                {isOwner && draft.expenseCodes.length > 1 && (
                  <button
                    type="button"
                    className={styles.categoryChipRemoveBtn}
                    title={`Remove ${cat}`}
                    onClick={() => handleRemoveCategory(cat)}
                  >
                    <X size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        {isOwner ? (
          <div className={styles.addCategoryRow}>
            <input
              type="text"
              className={styles.warmInput}
              placeholder="Add new category (e.g. Software, Equipment, Travel)..."
              value={newCategoryInput}
              onChange={(e) => setNewCategoryInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddCategory();
                }
              }}
            />
            <button
              type="button"
              className={styles.btnAddItemWarm}
              onClick={handleAddCategory}
            >
              <Plus size={14} /> Add Category
            </button>
          </div>
        ) : (
          <div style={{ fontSize: '12px', color: '#8C8075', fontStyle: 'italic' }}>
            Only the workspace owner can add or remove expense categories.
          </div>
        )}
      </div>

      {/* Card 3: Company Departments */}
      <div className={styles.settingsCard}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FolderTree size={18} /> Company Departments &amp; Cost Routing
            </div>
            <div className={styles.settingsCardDesc}>
              Define business departments and teams. Gemini AI Vision will intelligently route scanned receipts to the most relevant department.
            </div>
          </div>
          {!isOwner && (
            <span style={{ fontSize: '12px', background: '#F1E9DC', color: '#6A5E55', padding: '4px 10px', borderRadius: '8px', fontWeight: 600 }}>
              Owner Managed
            </span>
          )}
        </div>

        <div className={styles.categoryChipsContainer}>
          {draft.departments.map((dept) => (
            <div key={dept} className={styles.categoryChip}>
              <Building2 size={12} color="#7A222B" />
              <span>{dept}</span>
              {isOwner && draft.departments.length > 1 && (
                <button
                  type="button"
                  className={styles.categoryChipRemoveBtn}
                  title={`Remove ${dept}`}
                  onClick={() => handleRemoveDepartment(dept)}
                >
                  <X size={12} />
                </button>
              )}
            </div>
          ))}
        </div>

        {isOwner ? (
          <div className={styles.addCategoryRow}>
            <input
              type="text"
              className={styles.warmInput}
              placeholder="Add new department (e.g. Marketing, Legal, Logistics)..."
              value={newDeptInput}
              onChange={(e) => setNewDeptInput(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  handleAddDepartment();
                }
              }}
            />
            <button
              type="button"
              className={styles.btnAddItemWarm}
              onClick={handleAddDepartment}
            >
              <Plus size={14} /> Add Department
            </button>
          </div>
        ) : (
          <div style={{ fontSize: '12px', color: '#8C8075', fontStyle: 'italic' }}>
            Only the workspace owner can add or remove company departments.
          </div>
        )}
      </div>

      {/* Card 4: Column Customizer */}
      <div className={styles.settingsCard}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle} style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <FileSpreadsheet size={18} /> Spreadsheet Template Column Builder
            </div>
            <div className={styles.settingsCardDesc}>
              Toggle which columns are exported into the generated Cambodian business Excel (.xlsx) file.
            </div>
          </div>
        </div>

        <div className={styles.columnsGrid}>
          {draft.columns.map((col, idx) => (
            <div key={col.id || idx} className={styles.columnToggleItem}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span style={{ fontSize: '11px', color: '#8C8075', width: '16px' }}>{idx + 1}</span>
                <span style={{ color: '#1F1916' }}>{col.label}</span>
              </div>
              <input
                type="checkbox"
                checked={col.isVisible}
                onChange={(e) => {
                  const newCols = [...draft.columns];
                  newCols[idx] = { ...col, isVisible: e.target.checked };
                  edit({ columns: newCols });
                }}
                disabled={!isOwner}
                style={{ width: '18px', height: '18px', accentColor: '#7A222B', cursor: isOwner ? 'pointer' : 'not-allowed' }}
              />
            </div>
          ))}
        </div>
      </div>

      {isOwner && (
        <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: '12px', paddingBottom: '32px' }}>
          {isDirty && (
            <>
              <span style={{ fontSize: '13px', color: '#B7791F', fontWeight: 700 }}>You have unsaved changes</span>
              <button
                type="button"
                className={styles.btnOutlineWarm}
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
          <button
            type="button"
            className={styles.btnApproveReport}
            style={{ width: 'auto', padding: '12px 28px' }}
            onClick={handleSaveSettings}
            disabled={isSavingSettings}
          >
            {isSavingSettings ? 'Saving...' : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                <Save size={14} /> Save Workspace Settings
              </span>
            )}
          </button>
        </div>
      )}
    </div>
  );
}

