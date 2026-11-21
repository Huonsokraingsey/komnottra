'use client';

import React from 'react';
import type { ReceiptData } from '@/types';
import { formatDisplayDate } from '@/lib/dateUtils';
import styles from '@/styles/dashboard.module.css';
import { ShopName } from '@/components/ShopName';

/** Tag class for a receipt status (Pending / Approved / Rejected). */
export function statusTagClass(status: string): string {
  if (status === 'APPROVED') return styles.tagApproved;
  if (status === 'REJECTED') return styles.tagRejected;
  return styles.tagPending;
}

/** "APPROVED" -> "Approved" */
export function statusLabel(status: string): string {
  return status ? status.charAt(0) + status.slice(1).toLowerCase() : '';
}

export function formatAmount(r: ReceiptData): string {
  const sign = r.type === 'INCOME' ? '+' : '−';
  const total = Math.abs(Number(r.total) || 0);
  return r.currency === 'USD' ? `${sign}$${total.toFixed(2)}` : `${sign}${Math.round(total).toLocaleString()} ៛`;
}

/**
 * Phone layout for receipt tables: one compact row per receipt
 * (vendor + amount, then type · date · category, and the status).
 * Hidden on wider screens, where the table is shown instead.
 */
export function ReceiptRowList({
  receipts,
  onOpen,
  empty,
}: {
  receipts: ReceiptData[];
  onOpen: (r: ReceiptData) => void;
  empty?: React.ReactNode;
}) {
  if (receipts.length === 0) return <div className={styles.phoneOnly}>{empty}</div>;

  return (
    <ul className={styles.rowList}>
      {receipts.map((r) => {
        const isIncome = r.type === 'INCOME';
        return (
          <li key={r.id}>
            <button type="button" className={styles.rowListItem} onClick={() => onOpen(r)}>
              <span className={styles.rowListTop}>
                <span className={styles.rowListName}>
                  <ShopName name={r.payee} />
                </span>
                <span className={isIncome ? styles.batchCardAmountIncome : styles.batchCardAmountExpense}>
                  {formatAmount(r)}
                </span>
              </span>
              <span className={styles.rowListBottom}>
                <span className={styles.rowListMeta}>
                  <span className={isIncome ? styles.metaIncome : styles.metaExpense}>{isIncome ? 'Income' : 'Expense'}</span>
                  {' · '}
                  {formatDisplayDate(r.date)} · {r.expenseCode || 'General'}
                </span>
                <span className={`${styles.tag} ${statusTagClass(r.status)}`}>{statusLabel(r.status)}</span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
