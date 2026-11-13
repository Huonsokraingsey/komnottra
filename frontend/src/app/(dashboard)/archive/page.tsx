'use client';

import React from 'react';
import {
  ShieldCheck,
  Archive as ArchiveIcon,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import styles from '@/styles/dashboard.module.css';
import { formatDisplayDate } from '@/lib/dateUtils';

export default function ArchivePage() {
  const receipts = useReceiptList();
  const { handleOpenEditReceipt } = useUI();

  return (
    <div className={`${styles.pageStack} ${styles.pageStackWide}`}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Receipt Archive</h1>
          <p className={styles.pageSubtitle}>
            {receipts.length} original receipt {receipts.length === 1 ? 'photo' : 'photos'}. Tap one to inspect or edit it.
          </p>
        </div>
        <div className={styles.infoPill} style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
          <ShieldCheck size={13} /> Stored privately for your workspace
        </div>
      </div>

      {receipts.length === 0 ? (
        <div className={styles.emptyCard}>
          <div className={styles.emptyStateIcon}>
            <ArchiveIcon size={24} />
          </div>
          <div className={styles.emptyStateTitle}>Archive is empty</div>
          <div className={styles.emptyStateText}>
            Receipt photos and PDF attachments uploaded to this workspace will appear here.
          </div>
        </div>
      ) : (
        <div className={styles.photoGrid}>
          {receipts.map((r) => (
            <button
              key={r.id}
              type="button"
              className={styles.photoCard}
              onClick={() => handleOpenEditReceipt(r)}
              title="Click to inspect photo and edit details"
            >
              <div className={styles.photoThumb}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.imageUrl}
                  alt={r.payee}
                  loading="lazy"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                      target.src = target.src.replace('/uploads/', '/api/uploads/');
                    }
                  }}
                />
              </div>
              <div className={styles.photoTitle}>{r.payee}</div>
              <div className={styles.photoMeta}>
                {formatDisplayDate(r.date)} · {r.currency === 'USD' ? `$${Number(r.total).toFixed(2)}` : `${Math.round(r.total).toLocaleString()} ៛`}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
