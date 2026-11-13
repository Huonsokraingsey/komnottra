'use client';

import type { ReactNode } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import type { ReceiptLineItem } from '@/types';
import styles from '@/styles/dashboard.module.css';

interface LineItemsEditorProps {
  items: ReceiptLineItem[];
  onItemChange: (index: number, field: keyof ReceiptLineItem, value: string) => void;
  onAdd: () => void;
  onRemove: (index: number) => void;
  /** Shown on the right of the footer, e.g. the items-vs-total check. */
  footer?: ReactNode;
}

/** Editable table of a receipt's line items. Used by both receipt popups. */
export function LineItemsEditor({ items, onItemChange, onAdd, onRemove, footer }: LineItemsEditorProps) {
  return (
    <div className={styles.lineItems}>
      <div className={styles.lineItemsHead}>
        <label className={styles.formLabel}>Line Items & Quantities</label>
        <button className={`${styles.btnSecondary} ${styles.btnSmall}`} type="button" onClick={onAdd}>
          <Plus size={11} /> Add Item
        </button>
      </div>

      <div className={styles.lineItemsBox}>
        <div className={styles.lineItemsScroll}>
          <table className={styles.lineItemsTable}>
            <thead>
              <tr>
                <th>Item Description</th>
                <th className={styles.liQty}>Qty</th>
                <th className={styles.liPrice}>Price</th>
                <th className={styles.liAmount}>Amount</th>
                <th className={styles.liRemove}></th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, idx) => (
                <tr key={idx}>
                  <td>
                    <input
                      type="text"
                      className={styles.lineItemInput}
                      value={it.name || ''}
                      onChange={(e) => onItemChange(idx, 'name', e.target.value)}
                      placeholder="e.g. ICE-LATTE"
                    />
                  </td>
                  <td className={styles.liQty}>
                    <input
                      type="number"
                      min="1"
                      step="any"
                      className={styles.lineItemInput}
                      value={it.qty ?? ''}
                      onChange={(e) => onItemChange(idx, 'qty', e.target.value)}
                      placeholder="1"
                    />
                  </td>
                  <td className={styles.liPrice}>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className={styles.lineItemInput}
                      value={it.unitPrice ?? ''}
                      onChange={(e) => onItemChange(idx, 'unitPrice', e.target.value)}
                      placeholder="0.00"
                    />
                  </td>
                  <td className={styles.liAmount}>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      className={styles.lineItemInput}
                      value={it.total ?? ''}
                      onChange={(e) => onItemChange(idx, 'total', e.target.value)}
                      placeholder="0.00"
                    />
                  </td>
                  <td className={styles.liRemove}>
                    <button
                      className={`${styles.btnGhost} ${styles.btnIcon} ${styles.lineItemRemove}`}
                      type="button"
                      onClick={() => onRemove(idx)}
                      title="Remove line item"
                    >
                      <Trash2 size={13} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className={styles.lineItemsFoot}>
          <button className={styles.btnLink} type="button" onClick={onAdd}>
            <Plus size={12} /> Add another line item
          </button>
          {footer}
        </div>
      </div>
    </div>
  );
}

export default LineItemsEditor;
