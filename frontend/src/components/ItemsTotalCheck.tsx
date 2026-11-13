'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';
import styles from '@/styles/dashboard.module.css';

/**
 * Shows whether the line items add up to the receipt total, so a misread item
 * is caught before approval. When they don't match, offers to use the items' sum.
 */
export function ItemsTotalCheck({
  itemsSum,
  total,
  currency,
  onApplyItemsSum,
}: {
  itemsSum: number;
  total: number | string;
  currency: string;
  onApplyItemsSum: (sum: number) => void;
}) {
  const fmt = (n: number) =>
    currency === 'USD' ? `$${n.toFixed(2)}` : `${Math.round(n).toLocaleString()} ៛`;
  const totalNum = parseFloat(String(total)) || 0;

  if (itemsSum <= 0) {
    return <span style={{ color: 'var(--text-3)' }}>Add item amounts to check them against the total</span>;
  }

  const diff = itemsSum - totalNum;
  if (Math.abs(diff) <= 0.01) {
    return (
      <span style={{ color: 'var(--success)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        <CheckCircle2 size={13} /> Items add up to the total ({fmt(itemsSum)})
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <span style={{ color: 'var(--warning)', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        <AlertTriangle size={13} />
        Items add up to {fmt(itemsSum)}, {fmt(Math.abs(diff))} {diff > 0 ? 'more' : 'less'} than the total
      </span>
      <button
        className={`${styles.btnSecondary} ${styles.btnSmall}`}
        type="button"
        onClick={() => onApplyItemsSum(parseFloat(itemsSum.toFixed(2)))}
        title="Set the receipt total to the sum of the item amounts"
      >
        Use {fmt(itemsSum)} as total
      </button>
    </span>
  );
}
