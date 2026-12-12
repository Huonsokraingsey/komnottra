'use client';

import { AlertOctagon, Factory, Landmark, Loader2, ShieldCheck, ShieldX } from 'lucide-react';
import { usePriceCheck } from '@/hooks/useCamdxData';
import styles from '@/styles/dashboard.module.css';
import dash from '@/components/dashboard/Dashboard.module.css';
import t from '@/components/table/DataTable.module.css';
import c from './Camdx.module.css';
import { day, Problem, riel } from './format';
import type { PriceItem } from './types';

function Verdict({ item }: { item: PriceItem }) {
  if (!item.verdict) {
    return <span className={c.chip}>{item.market.n ? 'Too few prices' : 'No other prices'}</span>;
  }
  const pct = `${item.diffPct! > 0 ? '+' : ''}${item.diffPct}%`;
  if (item.verdict === 'above') return <span className={`${c.chip} ${c.chipBad}`}>{pct} above market</span>;
  if (item.verdict === 'below') return <span className={`${c.chip} ${c.chipOk}`}>{pct} below market</span>;
  return <span className={`${c.chip} ${c.chipOk}`}>Fair price</span>;
}

/** Your price as a dot on the market's range, with the median as a tick. */
function RangeBar({ item }: { item: PriceItem }) {
  const { min, max, median } = item.market;
  if (min === null || max === null || median === null) return null;
  const lo = Math.min(min, item.unit);
  const hi = Math.max(max, item.unit);
  const span = hi - lo || 1;
  const at = (v: number) => `${((v - lo) / span) * 100}%`;
  return (
    <div className={c.bar} aria-hidden>
      <span className={c.barRange} style={{ left: at(min), width: `calc(${at(max)} - ${at(min)})` }} />
      <span className={c.barMedian} style={{ left: at(median) }} />
      <span className={c.barYou} style={{ left: at(item.unit) }} />
    </div>
  );
}

function Patent({ ok, label }: { ok: boolean; label: string }) {
  return ok ? (
    <span className={`${c.chip} ${c.chipOk}`} title={label}>
      <ShieldCheck size={11} aria-hidden /> Patent
    </span>
  ) : (
    <span className={`${c.chip} ${c.chipWarn}`} title={label}>
      <ShieldX size={11} aria-hidden /> {label}
    </span>
  );
}

/**
 * Fair-price check: each item you bought next to what other businesses paid on invoices
 * GDT holds, who else sells it, who makes it (MISTI), and any open recall.
 */
export function PricesTab() {
  const { data, error, isLoading } = usePriceCheck(true);

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Comparing your prices with GDT invoices…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not reach CamDX.'} />;

  const s = data.summary;
  const recalls = data.items.filter((i) => i.recall);
  // What needs a look first: recalls, then prices above market, then other comparisons, then items with no market.
  const rank = (i: PriceItem) =>
    i.recall ? 0 : i.verdict === 'above' ? 1 : i.verdict ? 2 : i.market.n ? 3 : 4;
  const items = [...data.items].sort((a, b) => rank(a) - rank(b));

  return (
    <>
      <p className={c.company}>
        <span className={c.source}>
          <Landmark size={12} aria-hidden /> GDT e-invoices · MISTI product register
        </span>
        What <b>{data.company.name}</b> paid, next to other businesses&apos; invoices. Only medians and ranges are shown,
        never what one buyer paid.
      </p>

      {recalls.length > 0 && (
        <div className={c.alerts}>
          {recalls.map((i) => (
            <div key={`${i.documentId ?? i.receiptId}-${i.key}`} className={c.alert} role="alert">
              <AlertOctagon size={18} aria-hidden />
              <div>
                <b>{i.recall!.type === 'RECALL' ? 'Product recall' : 'Safety alert'}:</b> the Ministry of Industry
                (MISTI) {i.recall!.type === 'RECALL' ? 'recalled' : 'issued a safety alert on'} {i.recall!.product}{' '}
                batch {i.recall!.batch} from {i.recall!.maker} on {day(i.recall!.issuedOn)}. You bought {i.qty} from them
                on {day(i.date)} ({i.ref}). Check your stock for this batch and take it off sale.
              </div>
            </div>
          ))}
        </div>
      )}

      <div className={dash.stats}>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Items compared</span>
          <div className={dash.statValueRow}>
            <span className={dash.statValue}>
              {s.compared} <small style={{ fontSize: 14, color: 'var(--text-3)' }}>of {s.items}</small>
            </span>
          </div>
          <span className={dash.statSub}>needs 2+ other businesses&apos; prices</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Above market</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.above ? c.statBad : ''}`}>{s.above}</span>
          </div>
          <span className={dash.statSub}>15% or more over the median</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Paid over the median</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.overpaid ? c.statBad : ''}`}>{riel(s.overpaid)}</span>
          </div>
          <span className={dash.statSub}>on items above market</span>
        </div>
        <div className={dash.stat}>
          <span className={dash.statLabel}>Recall notices</span>
          <div className={dash.statValueRow}>
            <span className={`${dash.statValue} ${s.recalls ? c.statBad : ''}`}>{s.recalls}</span>
          </div>
          <span className={dash.statSub}>on products you bought</span>
        </div>
      </div>

      <div className={t.card}>
        <div className={t.scroll}>
          <table className={t.table}>
            <thead>
              <tr>
                <th>Item</th>
                <th className={t.right}>You paid</th>
                <th>Market (GDT invoices)</th>
                <th>Verdict</th>
                <th className={t.hideSmall}>Who else sells it</th>
              </tr>
            </thead>
            <tbody>
              {items.length === 0 ? (
                <tr>
                  <td colSpan={5} className={t.empty}>
                    No items with a price yet. Scan receipts with line items, or add GDT invoices to your books.
                  </td>
                </tr>
              ) : (
                items.map((i) => (
                  <tr key={`${i.documentId ?? i.receiptId}-${i.key}-${i.unit}`} className={t.row}>
                    <td>
                      <div className={t.primary}>{i.name}</div>
                      <div className={t.sub}>
                        {i.supplier} · {day(i.date)} · {i.source === 'einvoice' ? `GDT ${i.ref}` : `receipt ${i.ref}`}
                      </div>
                      {i.makers.length > 0 && (
                        <div className={c.lines}>
                          <Factory size={11} aria-hidden style={{ verticalAlign: -1 }} /> Made by{' '}
                          {i.makers.map((m) => m.name).join(', ')} (MISTI {i.makers[0].productCode})
                        </div>
                      )}
                    </td>
                    <td className={`${t.right} ${t.nowrap}`}>
                      <div className={t.amount}>{riel(i.unit)}</div>
                      <div className={t.sub}>× {i.qty}</div>
                    </td>
                    <td>
                      {i.market.median !== null ? (
                        <>
                          <div className={c.market}>
                            median <b>{riel(i.market.median)}</b> · {i.market.n} invoice{i.market.n === 1 ? '' : 's'}
                          </div>
                          <RangeBar item={i} />
                        </>
                      ) : (
                        <span className={c.market}>No other invoices for this item</span>
                      )}
                    </td>
                    <td>
                      <Verdict item={i} />
                      {i.overpaid > 0 && <div className={t.sub}>{riel(i.overpaid)} over</div>}
                    </td>
                    <td className={t.hideSmall}>
                      <ul className={c.sellers}>
                        {i.sellers.slice(0, 3).map((s) => (
                          <li key={s.id}>
                            <b>{s.name}</b>
                            {s.yours && <span className={`${c.chip} ${c.chipBrand}`}>yours</span>}
                            <span>{riel(s.medianPrice)}</span>
                            <Patent ok={s.patent.status === 'active'} label={s.patent.label} />
                            {s.area && <span className={t.sub}>{s.area}</span>}
                          </li>
                        ))}
                        {i.sellers.length === 0 && <li className={t.sub}>No other sellers on record</li>}
                      </ul>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
        <div className={t.footer}>
          <span>Dot: your price · tick: median · bar: range other businesses paid</span>
          <span>Prices in riel from VERIFIED MEF invoices</span>
        </div>
      </div>
    </>
  );
}
