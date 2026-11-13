'use client';

import React from 'react';
import { AlertTriangle, CheckCircle2 } from 'lucide-react';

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
    return <span style={{ color: '#8C8075' }}>Add item amounts to check them against the total</span>;
  }

  const diff = itemsSum - totalNum;
  if (Math.abs(diff) <= 0.01) {
    return (
      <span style={{ color: '#137333', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        <CheckCircle2 size={13} /> Items add up to the total ({fmt(itemsSum)})
      </span>
    );
  }

  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
      <span style={{ color: '#B45309', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
        <AlertTriangle size={13} />
        Items add up to {fmt(itemsSum)}, {fmt(Math.abs(diff))} {diff > 0 ? 'more' : 'less'} than the total
      </span>
      <button
        type="button"
        onClick={() => onApplyItemsSum(parseFloat(itemsSum.toFixed(2)))}
        style={{
          background: '#EFE8DE',
          border: 'none',
          borderRadius: '4px',
          color: '#7A222B',
          padding: '3px 8px',
          fontSize: '11px',
          fontWeight: 700,
          cursor: 'pointer',
          whiteSpace: 'nowrap',
        }}
        title="Set the receipt total to the sum of the item amounts"
      >
        Use {fmt(itemsSum)} as total
      </button>
    </span>
  );
}
