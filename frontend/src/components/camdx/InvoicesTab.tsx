'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { BookPlus, CheckCircle2, FileWarning, Landmark, Loader2, ReceiptText } from 'lucide-react';
import { useAddInvoices, useGdtInvoices } from '@/hooks/useCamdxData';
import styles from '@/styles/dashboard.module.css';
import dash from '@/components/dashboard/Dashboard.module.css';
import t from '@/components/table/DataTable.module.css';
import c from './Camdx.module.css';
import { day, month, Problem, riel } from './format';
import type { GdtInvoice } from './types';

type Side = 'purchase' | 'sale';

/**
 * Books from GDT e-invoices: what GDT already holds for this company, and one click to put
 * the missing ones in the books (as receipts waiting for approval).
 */
export function InvoicesTab({ canEdit }: { canEdit: boolean }) {
  const { data, error, isLoading } = useGdtInvoices(true);
  const add = useAddInvoices();
  const [side, setSide] = useState<Side>('purchase');
  const [picked, setPicked] = useState<string[]>([]);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);

  const rows: GdtInvoice[] = useMemo(
    () => (side === 'purchase' ? data?.purchases : data?.sales) ?? [],
    [data, side]
  );
  const addable = rows.filter((r) => !r.inBooks);
  const chosen = picked.filter((id) => addable.some((r) => r.id === id));

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Asking GDT through CamDX…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not reach CamDX.'} />;

  const s = data.summary;
  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const allPicked = addable.length > 0 && addable.every((r) => chosen.includes(r.id));
  const toggleAll = () => setPicked(allPicked ? [] : addable.map((r) => r.id));

  const addChosen = (ids: string[]) => {
    setNotice(null);
    add.mutate(ids, {
      onSuccess: (res) => {
        setPicked([]);
        setNotice({ ok: true, text: res.message });
      },
      onError: (e) => setNotice({ ok: false, text: (e as Error).message }),
    });
  };

  return (
    <>
      <p className={c.company}>
        <span className={c.source}>
          <Landmark size={12} aria-hidden /> General Department of Taxation
        </span>
        Invoices GDT holds for <b>{data.company.name}</b> ({data.company.tin}), read through CamDX.
      </p>

      <div className={dash.stats}>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Purchases not in your books</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.purchasesMissing ? c.statWarn : ''}`}>{s.purchasesMissing}</span>
          </div>
          <span className={dash.statSub}>{riel(s.purchasesMissingTotal)} spent with no receipt</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>VAT you can claim</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.vatToClaim ? c.statGood : ''}`}>{riel(s.vatToClaim)}</span>
          </div>
          <span className={dash.statSub}>on invoices the supplier declared to GDT</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Sales not in your books</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>{s.salesMissing}</span>
          </div>
          <span className={dash.statSub}>income to record</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Sales not declared</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.salesNotFiled ? c.statBad : ''}`}>{s.salesNotFiled}</span>
          </div>
          <span className={dash.statSub}>missing from your GDT sales return</span>
        </div>
      </div>

      <div className={t.toolbar}>
        <div className={t.tabs} role="tablist" aria-label="Invoices">
          {(
            [
              ['purchase', 'Bought', data.purchases.length],
              ['sale', 'Sold', data.sales.length],
            ] as const
          ).map(([id, label, n]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={side === id}
              className={`${t.tab} ${side === id ? t.tabActive : ''}`}
              onClick={() => {
                setSide(id);
                setPicked([]);
              }}
            >
              {label}
              <span className={t.tabCount}>{n}</span>
            </button>
          ))}
        </div>
        {canEdit && (
          <div className={t.toolbarRight}>
            <button
              type="button"
              className={`${t.bulkButton} ${t.bulkApprove}`}
              disabled={add.isPending || (chosen.length === 0 && addable.length === 0)}
              onClick={() => addChosen(chosen.length ? chosen : addable.map((r) => r.id))}
            >
              {add.isPending ? <Loader2 size={14} className={styles.spin} aria-hidden /> : <BookPlus size={14} aria-hidden />}
              {chosen.length ? 'Add to books' : 'Add all missing'}
              <span className={t.bulkCount}>{chosen.length || addable.length}</span>
            </button>
          </div>
        )}
      </div>

      {notice && (
        <div className={`${styles.noticeBox} ${notice.ok ? styles.noticeBoxSuccess : styles.noticeBoxError}`} role="status">
          {notice.text}{' '}
          {notice.ok && (
            <Link href="/approvals" style={{ color: 'inherit' }}>
              Open Approvals
            </Link>
          )}
        </div>
      )}

      <div className={t.card}>
        <div className={t.scroll}>
          <table className={t.table}>
            <thead>
              <tr>
                {canEdit && (
                  <th className={t.checkCell}>
                    <input
                      type="checkbox"
                      className={t.checkbox}
                      aria-label="Pick every invoice not in your books"
                      checked={allPicked}
                      onChange={toggleAll}
                      disabled={addable.length === 0}
                    />
                  </th>
                )}
                <th>{side === 'purchase' ? 'Supplier' : 'Customer'}</th>
                <th className={t.hideSmall}>Invoice</th>
                <th className={t.right}>VAT</th>
                <th className={t.right}>Total</th>
                <th className={t.hideSmall}>Declared to GDT</th>
                <th>In your books</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td colSpan={canEdit ? 7 : 6} className={t.empty}>
                    {side === 'purchase' ? 'GDT holds no invoices issued to your company.' : 'GDT holds no invoices from your company.'}
                  </td>
                </tr>
              ) : (
                rows.map((r) => {
                  const isPicked = chosen.includes(r.id);
                  return (
                    <tr key={r.id} className={`${t.row} ${isPicked ? t.rowSelected : ''}`}>
                      {canEdit && (
                        <td className={t.checkCell}>
                          {!r.inBooks && (
                            <input
                              type="checkbox"
                              className={t.checkbox}
                              aria-label={`Pick invoice ${r.ref}`}
                              checked={isPicked}
                              onChange={() => toggle(r.id)}
                            />
                          )}
                        </td>
                      )}
                      <td>
                        <div className={t.primary}>{r.counterparty.name}</div>
                        <div className={t.sub}>{r.counterparty.tin}</div>
                        <div className={c.lines}>
                          {r.lines
                            .slice(0, 2)
                            .map((l) => `${l.qty} × ${l.name} @ ${riel(l.unitPrice)}`)
                            .join(' · ')}
                          {r.lines.length > 2 ? ` · +${r.lines.length - 2} more` : ''}
                        </div>
                      </td>
                      <td className={t.hideSmall}>
                        <div className={t.primary}>
                          <ReceiptText size={13} aria-hidden style={{ verticalAlign: -2, marginRight: 4 }} />
                          {r.ref}
                        </div>
                        <div className={t.sub}>{day(r.date)}</div>
                      </td>
                      <td className={`${t.right} ${t.nowrap}`}>{r.vat ? riel(r.vat) : '—'}</td>
                      <td className={`${t.right} ${t.amount}`}>{riel(r.total)}</td>
                      <td className={t.hideSmall}>
                        {r.filed ? (
                          <span className={`${c.chip} ${c.chipOk}`}>
                            <CheckCircle2 size={11} aria-hidden />
                            {side === 'purchase' ? 'By supplier' : 'In your return'} · {month(r.filed.period)}
                          </span>
                        ) : (
                          <span className={`${c.chip} ${side === 'sale' ? c.chipBad : c.chipWarn}`}>
                            <FileWarning size={11} aria-hidden /> Not declared
                          </span>
                        )}
                      </td>
                      <td>
                        {r.inBooks ? (
                          <span className={`${c.chip} ${r.inBooks.status === 'APPROVED' ? c.chipOk : c.chipBrand}`}>
                            {r.inBooks.label}
                          </span>
                        ) : (
                          <span className={`${c.chip} ${c.chipWarn}`}>Missing</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className={t.footer}>
          <span>
            {chosen.length} of {addable.length} missing picked
          </span>
          <span>Added invoices go to Approvals like any receipt, already checked against GDT.</span>
        </div>
      </div>
    </>
  );
}
