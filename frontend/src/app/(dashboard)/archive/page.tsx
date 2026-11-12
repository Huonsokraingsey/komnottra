'use client';

import React from 'react';
import {
  ShieldCheck,
  Archive as ArchiveIcon,
} from 'lucide-react';
import { useUI } from '@/context/UIContext';
import { useReceiptList } from '@/hooks/useReceipts';
import { TRANSLATIONS } from '@/types';
import styles from '@/app/page.module.css';

const t = TRANSLATIONS.en;

export default function ArchivePage() {
  const receipts = useReceiptList();
  const { handleOpenEditReceipt } = useUI();

  return (
    <div>
      <div style={{ fontSize: '11px', fontWeight: 700, color: '#8C8075', letterSpacing: '0.08em', marginBottom: '4px' }}>
        {receipts.length} ORIGINAL RECEIPTS
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '24px' }}>
        <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916' }}>
          {t.archive}
        </h2>
        <div style={{ background: '#7A222B', color: '#FFF', padding: '6px 12px', borderRadius: '20px', fontSize: '11px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '6px' }}>
          <ShieldCheck size={13} /> Original images stored securely on your server
        </div>
      </div>

      <div className={styles.archiveGrid}>
        {receipts.length === 0 ? (
          <div style={{ gridColumn: '1 / -1', textAlign: 'center', padding: '48px 16px', color: '#8C8075', background: '#FFFDF8', borderRadius: '16px', border: '1px solid #EFE8DE' }}>
            <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '12px' }}>
              <ArchiveIcon size={36} color="#8C8075" />
            </div>
            <div style={{ fontWeight: 700, fontSize: '16px', color: '#1F1916' }}>Archive is empty</div>
            <div style={{ fontSize: '13px', marginTop: '6px' }}>Receipt photos and PDF attachments uploaded to this workspace will appear here.</div>
          </div>
        ) : (
          receipts.map((r) => (
            <div
              key={r.id}
              className={styles.archiveCard}
              onClick={() => handleOpenEditReceipt(r)}
              title="Click to inspect photo and edit details"
            >
              <div className={styles.archivePaperGraphic}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={r.imageUrl}
                  alt={r.payee}
                  style={{ width: '80%', height: '80%', objectFit: 'contain' }}
                  onError={(e) => {
                    const target = e.currentTarget;
                    if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
                      target.src = target.src.replace('/uploads/', '/api/uploads/');
                    }
                  }}
                />
              </div>
              <div style={{ fontWeight: 700, fontSize: '13px' }}>{r.payee}</div>
              <div style={{ fontSize: '12px', color: '#8C8075' }}>
                {r.date} · {r.currency === 'USD' ? `$${r.total}` : `${r.total.toLocaleString()} ៛`}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

