'use client';

import React, { useState } from 'react';
import {
  ShieldCheck,
  Archive as ArchiveIcon,
  Search,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import styles from '@/styles/dashboard.module.css';
import t from '@/components/table/DataTable.module.css';
import { formatDisplayDate } from '@/lib/dateUtils';
import { ShopName, shopLabel } from '@/components/ShopName';

export default function ArchivePage() {
  const receipts = useReceiptList();
  const { handleOpenEditReceipt } = useUI();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const shown = q
    ? receipts.filter((r) =>
        [shopLabel(r.payee), r.receiptNo, r.vendorTin, r.expenseCode, formatDisplayDate(r.date)]
          .filter(Boolean)
          .some((v) => String(v).toLowerCase().includes(q)),
      )
    : receipts;

  return (
    <div className={`${styles.pageStack} ${styles.pageStackWide}`}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>Receipt Archive</h1>
          <p className={styles.pageSubtitle}>
            {receipts.length} {receipts.length === 1 ? 'receipt' : 'receipts'} with their original photos. Tap one to inspect or edit it.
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
            Photos of the receipts submitted in this workspace will appear here.
          </div>
        </div>
      ) : (
        <>
        <div className={t.toolbar}>
          <label className={t.search}>
            <Search size={15} aria-hidden />
            <input
              type="search"
              className={t.searchInput}
              placeholder="Search shop, TIN, receipt no. or date"
              aria-label="Search the archive"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          {q && (
            <span className={t.sub}>
              {shown.length} of {receipts.length}
            </span>
          )}
        </div>
        {shown.length === 0 && <div className={`${t.card} ${t.empty}`}>Nothing matches &quot;{query}&quot;.</div>}
        <div className={styles.photoGrid}>
          {shown.map((r) => (
            <button
              key={r.id}
              type="button"
              className={styles.photoCard}
              onClick={() => handleOpenEditReceipt(r)}
              title="Click to inspect photo and edit details"
            >
              <div className={styles.photoThumb}>
                {r.photos.length > 1 && <span className={styles.pageCountBadge}>{r.photos.length} pages</span>}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.photos[0]?.url}
                  alt={shopLabel(r.payee)}
                  loading="lazy"
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                      target.src = target.src.replace('/uploads/', '/api/uploads/');
                    }
                  }}
                />
              </div>
              <div className={styles.photoTitle}>
                <ShopName name={r.payee} />
              </div>
              <div className={styles.photoMeta}>
                {formatDisplayDate(r.date)} · {r.currency === 'USD' ? `$${Number(r.total).toFixed(2)}` : `${Math.round(r.total).toLocaleString()} ៛`}
              </div>
            </button>
          ))}
        </div>
        </>
      )}
    </div>
  );
}
