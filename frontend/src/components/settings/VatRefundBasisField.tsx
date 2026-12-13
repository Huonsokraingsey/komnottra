'use client';

import { useSetRefundBasis } from '@/hooks/useCamdxData';
import type { VatRefundBasis } from '@/components/camdx/types';
import styles from '@/styles/dashboard.module.css';

const OPTIONS: { value: '' | VatRefundBasis; label: string }[] = [
  { value: '', label: 'Most businesses: after more than 3 months of credit' },
  { value: 'EXPORTER', label: 'Exporter: any month' },
  { value: 'QIP', label: 'Qualified investment project (QIP): any month' },
];

/**
 * When the business may ask GDT for a VAT refund (Prakas 576): exporters and QIPs any month
 * with a credit, everyone else after more than three months of credit in a row. Saved straight away.
 */
export function VatRefundBasisField({
  value,
  canEdit,
  onNotice,
}: {
  value: VatRefundBasis | null | undefined;
  canEdit: boolean;
  onNotice: (message: string, tone?: 'success' | 'error') => void;
}) {
  const setBasis = useSetRefundBasis();
  return (
    <div>
      <label htmlFor="settings-vat-basis" className={styles.formLabel}>
        When can you ask for a VAT refund?
      </label>
      <select
        id="settings-vat-basis"
        className={styles.formInput}
        value={value ?? ''}
        disabled={!canEdit || setBasis.isPending}
        onChange={(e) =>
          setBasis.mutate((e.target.value || null) as VatRefundBasis | null, {
            onSuccess: () => onNotice('Saved. The VAT refund page now follows this rule.', 'success'),
            onError: (err) => onNotice((err as Error).message, 'error'),
          })
        }
      >
        {OPTIONS.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
      <span className={styles.fieldHint}>
        GDT&apos;s rule. Pick exporter or QIP only if GDT recognises your business as one. Saved straight away.
      </span>
    </div>
  );
}
