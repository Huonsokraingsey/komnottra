'use client';

import { Fragment, useState } from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  BellRing,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Download,
  FileCheck2,
  FileText,
  Hourglass,
  Landmark,
  Loader2,
  Send,
  ShieldCheck,
  Undo2,
  Wrench,
} from 'lucide-react';
import { useFileVat, useSetFixedAsset, useSetRefundBasis, useVat, useWithdrawVat } from '@/hooks/useCamdxData';
import { useConfirm } from '@/context/ConfirmContext';
import styles from '@/styles/dashboard.module.css';
import dash from '@/components/dashboard/Dashboard.module.css';
import t from '@/components/table/DataTable.module.css';
import c from './Camdx.module.css';
import { day, month, Problem, riel, stamp } from './format';
import { FormPreview } from './FormPreview';
import type { VatBox, VatCheck, VatLine, VatRefundBasis, VatResponse } from './types';

const STATUS = {
  ok: { label: 'Claimable', chip: c.chipOk, icon: CheckCircle2 },
  fix: { label: 'Fix needed', chip: c.chipWarn, icon: Wrench },
  no: { label: 'Not creditable', chip: c.chipBad, icon: CircleSlash },
} as const;

const CHECK_ICON = { ok: CheckCircle2, warn: AlertTriangle, fail: CircleSlash, info: CheckCircle2 } as const;
const CHECK_CLASS = { ok: c.checkOk, warn: c.checkWarn, fail: c.checkFail, info: c.checkOk } as const;

/** Box amounts as on Form VAT 200: an empty box reads NIL. */
const boxValue = (n: number | undefined) => (n ? riel(n) : 'NIL');

function workingDaysUntil(iso: string | null): number | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-').map(Number);
  const end = Date.UTC(y, m - 1, d);
  const now = new Date();
  let cur = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  let n = 0;
  while (cur < end) {
    cur += 86_400_000;
    const wd = new Date(cur).getUTCDay();
    if (wd !== 0 && wd !== 6) n += 1;
  }
  return n;
}

/**
 * VAT refund preparation: each purchase checked against GDT and MOC records through CamDX,
 * the month's Form VAT 200 boxes from the lines that pass, and the refund claim (simulated).
 */
export function VatTab({ canEdit }: { canEdit: boolean }) {
  const [period, setPeriod] = useState<string | null>(null);
  const { data, error, isLoading, isFetching } = useVat(period);
  const [open, setOpen] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showForm, setShowForm] = useState(false);
  const fileVat = useFileVat();
  const withdraw = useWithdrawVat();
  const setFixed = useSetFixedAsset();
  const setBasis = useSetRefundBasis();
  const confirm = useConfirm();

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Checking your purchases with GDT and MOC through CamDX…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not reach CamDX.'} />;

  const s = data.summary;
  const filed = data.filed;
  const editable = canEdit && !filed;

  const submit = async (choice: 'REFUND' | 'CARRY_FORWARD') => {
    const refund = choice === 'REFUND';
    const ok = await confirm({
      title: refund ? `Ask GDT to refund ${riel(s.credit)}?` : `File the ${month(data.period)} return?`,
      message: refund
        ? `${data.preReview.claimed} invoice(s) go in Box 20, each already matched to GDT's records (see the pre-review). Lines that need fixing are held back. This is a simulation: nothing is sent to GDT.`
        : s.credit > 0
          ? `${riel(s.credit)} of credit carries to next month's box 05.`
          : `${riel(s.toPay)} of VAT to pay (box 16).`,
      confirmLabel: refund ? 'Submit claim' : 'File return',
    });
    if (!ok) return;
    setNotice(null);
    fileVat.mutate(
      { period: data.period, choice },
      {
        onSuccess: (res) => setNotice({ ok: true, text: res.message }),
        onError: (e) => setNotice({ ok: false, text: (e as Error).message }),
      }
    );
  };

  const undo = async () => {
    const ok = await confirm({
      title: 'Withdraw this filing?',
      message: 'The lines go back to being editable, and you can file again.',
      confirmLabel: 'Withdraw',
      tone: 'danger',
    });
    if (!ok) return;
    setNotice(null);
    withdraw.mutate(data.period, {
      onSuccess: (res) => setNotice({ ok: true, text: res.message }),
      onError: (e) => setNotice({ ok: false, text: (e as Error).message }),
    });
  };

  return (
    <>
      <div className={c.vatHead}>
        <p className={c.company}>
          <span className={c.source}>
            <Landmark size={12} aria-hidden /> GDT · MOC
          </span>
          VAT return for <b>{data.enterprise.name || data.company.name}</b> ({data.company.tin}), checked through CamDX.
        </p>
        <label className={c.monthPick}>
          Month
          <select
            className={c.input}
            value={data.period}
            onChange={(e) => {
              setOpen(null);
              setNotice(null);
              setPeriod(e.target.value);
            }}
          >
            {data.periods.map((p) => (
              <option key={p} value={p}>
                {month(p)}
              </option>
            ))}
          </select>
          {isFetching && <Loader2 size={14} className={styles.spin} aria-hidden />}
        </label>
      </div>

      {showForm ? (
        <FormPreview period={data.period} canEdit={canEdit} onClose={() => setShowForm(false)} />
      ) : (
        <>
          {data.reminders.length > 0 && (
            <div className={c.alerts}>
              {data.reminders.map((r) => (
                <div key={r.message} className={`${c.alert} ${r.level === 'info' ? c.alertInfo : ''}`} role="status">
                  <BellRing size={16} aria-hidden />
                  <div>{r.message}</div>
                </div>
              ))}
            </div>
          )}

          <div className={dash.stats}>
            <div className={dash.stat}>
              <span className={dash.statLabel}>Input VAT you can claim</span>
              <div className={dash.statValueRow}>
                <span className={`${dash.statValue} ${s.claimable ? c.statGood : ''}`}>{riel(s.claimable)}</span>
              </div>
              <span className={dash.statSub}>
                box 08 · {s.lines.ok} line{s.lines.ok === 1 ? '' : 's'} passed every check
                {s.waitingApproval ? ` · ${riel(s.waitingApproval)} waiting for approval` : ''}
              </span>
            </div>
            <div className={dash.stat}>
              <span className={dash.statLabel}>Needs fixing</span>
              <div className={dash.statValueRow}>
                <span className={`${dash.statValue} ${s.toFix ? c.statWarn : ''}`}>{riel(s.toFix)}</span>
              </div>
              <span className={dash.statSub}>
                {s.lines.fix} line{s.lines.fix === 1 ? '' : 's'} held back · {riel(s.notCreditable)} not creditable
              </span>
            </div>
            <div className={dash.stat}>
              <span className={dash.statLabel}>Output VAT on sales</span>
              <div className={dash.statValueRow}>
                <span className={dash.statValue}>{riel(s.outputVat)}</span>
              </div>
              <span className={dash.statSub}>
                box 15 · {data.sales.declared ? `${data.sales.invoices} invoices in your GDT sales return` : 'no sales return found'}
              </span>
            </div>
            <div className={dash.stat}>
              <span className={dash.statLabel}>{s.credit > 0 ? 'VAT credit' : 'VAT to pay'}</span>
              <div className={dash.statValueRow}>
                <span className={`${dash.statValue} ${s.credit > 0 ? c.statGood : s.toPay ? c.statBad : ''}`}>
                  {riel(s.credit > 0 ? s.credit : s.toPay)}
                </span>
              </div>
              <span className={dash.statSub}>
                {s.credit > 0
                  ? data.refund.eligible
                    ? 'box 11 − box 15: you can ask for a refund'
                    : `carries forward (box 18)${data.refund.eligibleFrom ? ` · refund from ${month(data.refund.eligibleFrom)}` : ''}`
                  : 'box 15 − box 11'}{' '}
                · due {day(data.dueDate)} on E-Filing
              </span>
            </div>
          </div>

          {notice && (
            <div className={`${styles.noticeBox} ${notice.ok ? styles.noticeBoxSuccess : styles.noticeBoxError}`} role="status">
              {notice.text}
            </div>
          )}

          <div className={c.vatGrid}>
            <Lines
              data={data}
              open={open}
              setOpen={setOpen}
              editable={editable}
              onFixed={(receiptId, fixedAsset) => setFixed.mutate({ receiptId, fixedAsset })}
            />

            <div className={c.vatSide}>
              <FormBoxes data={data} />
              <Filing
                data={data}
                canEdit={canEdit}
                busy={fileVat.isPending || withdraw.isPending}
                onSubmit={submit}
                onWithdraw={undo}
                onPreview={() => setShowForm(true)}
                basisBusy={setBasis.isPending}
                onBasis={(basis) =>
                  setBasis.mutate(basis, { onError: (e) => setNotice({ ok: false, text: (e as Error).message }) })
                }
              />
              <PreReview data={data} />
            </div>
          </div>

          <p className={c.disclaimer}>
            Komnottra identifies potential VAT credits and prepares supporting records; GDT remains responsible for
            eligibility and approval. {data.simulated.join(' ')}
          </p>
        </>
      )}
    </>
  );
}

function Lines({
  data,
  open,
  setOpen,
  editable,
  onFixed,
}: {
  data: VatResponse;
  open: string | null;
  setOpen: (id: string | null) => void;
  editable: boolean;
  onFixed: (receiptId: string, value: boolean) => void;
}) {
  return (
    <div className={t.card}>
      <div className={t.scroll}>
        <table className={t.table}>
          <thead>
            <tr>
              <th aria-label="Details" style={{ width: 28 }} />
              <th>Supplier</th>
              <th className={t.hideSmall}>Invoice</th>
              <th className={t.right}>VAT</th>
              <th>Status</th>
              <th className={t.hideSmall} title="Fixed asset: circled on Box 20">
                Asset
              </th>
            </tr>
          </thead>
          <tbody>
            {data.lines.length === 0 ? (
              <tr>
                <td colSpan={6} className={t.empty}>
                  No purchases this month. Scan your purchase receipts and tax invoices to check them.
                </td>
              </tr>
            ) : (
              data.lines.map((l) => {
                const isOpen = open === l.receiptId;
                const st = STATUS[l.status];
                const waiting = l.status === 'ok' && !l.counts;
                const Icon = waiting ? Hourglass : st.icon;
                return (
                  <Fragment key={l.receiptId}>
                    <tr className={`${t.row} ${c.clickRow}`} onClick={() => setOpen(isOpen ? null : l.receiptId)}>
                      <td>
                        <button
                          type="button"
                          className={c.expand}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? 'Hide' : 'Show'} the checks for ${l.ref || 'this receipt'}`}
                        >
                          {isOpen ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                        </button>
                      </td>
                      <td>
                        <div className={t.primary}>{l.supplier.officialName || l.supplier.name || 'No shop name'}</div>
                        <div className={t.sub}>
                          {l.supplier.tin || 'No TIN'}
                          {l.fromEInvoice ? ' · from GDT e-invoice' : ''}
                        </div>
                      </td>
                      <td className={t.hideSmall}>
                        <div className={t.primary}>{l.ref || '—'}</div>
                        <div className={t.sub}>{day(l.date) || l.date}</div>
                      </td>
                      <td className={`${t.right} ${t.nowrap}`}>
                        <div className={t.amount}>{l.vat ? riel(l.vat) : '—'}</div>
                        <div className={t.sub}>of {riel(l.total)}</div>
                      </td>
                      <td>
                        <span className={`${c.chip} ${waiting ? c.chipBrand : st.chip}`}>
                          <Icon size={11} aria-hidden />
                          {waiting ? 'Approve to claim' : st.label}
                        </span>
                      </td>
                      <td className={t.hideSmall} onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className={t.checkbox}
                          aria-label={`Fixed asset: ${l.ref || l.supplier.name}`}
                          checked={l.fixedAsset}
                          disabled={!editable || l.status === 'no'}
                          onChange={(e) => onFixed(l.receiptId, e.target.checked)}
                        />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className={c.detailRow}>
                        <td />
                        <td colSpan={5}>
                          <Checks line={l} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })
            )}
          </tbody>
        </table>
      </div>
      <div className={t.footer}>
        <span>
          {data.summary.lines.ok} claimable · {data.summary.lines.fix} to fix · {data.summary.lines.no} not creditable
        </span>
        <span>Only approved, claimable lines go in Box 20.</span>
      </div>
    </div>
  );
}

function Checks({ line }: { line: VatLine }) {
  const fixable = line.status !== 'ok' || line.approval === 'PENDING';
  return (
    <div className={c.vatChecks}>
      <ul>
        {line.checks.map((ck: VatCheck) => {
          const Icon = CHECK_ICON[ck.level];
          return (
            <li key={ck.code} className={CHECK_CLASS[ck.level]}>
              <Icon size={14} aria-hidden />
              <div>
                <b>{ck.label}</b> {ck.message}
              </div>
              <span className={c.checkSource}>{ck.source}</span>
            </li>
          );
        })}
      </ul>
      {fixable && (
        <p className={c.vatFix}>
          {line.approval === 'PENDING' ? (
            <>
              Waiting for approval. <Link href="/approvals">Open Approvals</Link> to approve or fix it.
            </>
          ) : (
            <>
              Fix the receipt in <Link href="/archive">Archive</Link>: the checks run again the next time you open this
              page.
            </>
          )}
        </p>
      )}
    </div>
  );
}

const INPUT_ROWS: [string, VatBox | null, VatBox | null][] = [
  ['Credit from last month', null, '05'],
  ['Non-taxable or non-creditable purchases', '06', null],
  ['Local purchases at 10%', '07', '08'],
  ['Imports at 10%', '09', '10'],
  ['Total input tax (05+08+10)', null, '11'],
];
const OUTPUT_ROWS: [string, VatBox | null, VatBox | null][] = [
  ['Non-taxable sales', '12', null],
  ['Exports (0%)', '13', null],
  ['Sales at 10%', '14', '15'],
];

function FormBoxes({ data }: { data: VatResponse }) {
  const b = data.filed?.boxes ?? data.boxes;
  const row = ([label, left, right]: [string, VatBox | null, VatBox | null]) => (
    <tr key={label}>
      <th scope="row">{label}</th>
      <td>{left && <BoxCell box={left} value={b[left]} />}</td>
      <td>{right && <BoxCell box={right} value={b[right]} />}</td>
    </tr>
  );
  return (
    <section className={c.panel} aria-label="Form VAT 200">
      <div className={c.panelHead}>
        <div>
          <h2 className={c.panelTitle}>Form VAT 200 · {month(data.period)}</h2>
          <p className={c.panelNote}>
            Return for Value Added Tax · due by {day(data.dueDate)}
            {data.filed ? ' · as filed' : ''}
          </p>
        </div>
      </div>
      <table className={c.boxes}>
        <thead>
          <tr>
            <th>Input (purchases)</th>
            <th>Value excl. VAT</th>
            <th>VAT</th>
          </tr>
        </thead>
        <tbody>{INPUT_ROWS.map(row)}</tbody>
        <thead>
          <tr>
            <th>Output (sales)</th>
            <th>Value excl. VAT</th>
            <th>VAT</th>
          </tr>
        </thead>
        <tbody>{OUTPUT_ROWS.map(row)}</tbody>
        <tbody>
          <tr className={c.boxesResult}>
            <th scope="row">Pay the difference (15 − 11)</th>
            <td />
            <td>
              <BoxCell box="16" value={b['16']} />
            </td>
          </tr>
          <tr className={c.boxesResult}>
            <th scope="row">Refund (11 − 15)</th>
            <td />
            <td>
              <BoxCell box="17" value={b['17']} />
            </td>
          </tr>
          <tr className={c.boxesResult}>
            <th scope="row">Credit carried forward</th>
            <td />
            <td>
              <BoxCell box="18" value={b['18']} />
            </td>
          </tr>
        </tbody>
      </table>
      <p className={c.panelNote}>
        Box 20 lists the {data.summary.lines.ok} claimable line(s). Imports (09/10) and exports need customs declarations.
      </p>
    </section>
  );
}

function BoxCell({ box, value }: { box: VatBox; value: number | undefined }) {
  return (
    <span className={c.boxCell}>
      <span className={c.boxNo}>{box}</span>
      <span className={value ? c.boxAmount : c.boxNil}>{boxValue(value)}</span>
    </span>
  );
}

function Filing({
  data,
  canEdit,
  busy,
  onSubmit,
  onWithdraw,
  basisBusy,
  onBasis,
  onPreview,
}: {
  data: VatResponse;
  canEdit: boolean;
  busy: boolean;
  onSubmit: (choice: 'REFUND' | 'CARRY_FORWARD') => void;
  onWithdraw: () => void;
  basisBusy: boolean;
  onBasis: (basis: VatRefundBasis | null) => void;
  onPreview: () => void;
}) {
  const s = data.summary;
  const r = data.refund;
  const f = data.filed;
  const pack = (
    <div className={c.fileButtons}>
      <button type="button" className={styles.btnSecondary} onClick={onPreview}>
        <FileText size={14} aria-hidden /> Form VAT 200 (PDF)
      </button>
      <a className={styles.btnSecondary} href={`/api/camdx/vat/${data.period}/pack`} download>
        <Download size={14} aria-hidden /> Refund pack (Excel)
      </a>
    </div>
  );

  if (!f) {
    return (
      <section className={c.panel} aria-label="File the return">
        <div>
          <h2 className={c.panelTitle}>
            {s.credit <= 0 ? 'File the return' : r.eligible ? 'Refund or carry forward' : 'Carry the credit forward'}
          </h2>
          <p className={c.panelNote}>
            {s.credit > 0
              ? r.eligible
                ? `Box 11 exceeds box 15 by ${riel(s.credit)}. Ask for a refund, or keep it as credit for next month.`
                : `Box 11 exceeds box 15 by ${riel(s.credit)}. It goes in box 18 and carries to next month's box 05.`
              : s.toPay > 0
                ? `${riel(s.toPay)} of VAT to pay this month.`
                : 'Nothing to pay or claim this month.'}
          </p>
        </div>
        {s.credit > 0 && <RefundRule data={data} canEdit={canEdit} busy={basisBusy} onBasis={onBasis} />}
        {canEdit && (
          <div className={c.fileButtons}>
            {s.credit > 0 && r.eligible && (
              <button type="button" className={styles.btnPrimary} disabled={busy} onClick={() => onSubmit('REFUND')}>
                {busy ? <Loader2 size={14} className={styles.spin} aria-hidden /> : <Send size={14} aria-hidden />}
                Ask for a refund · {riel(s.credit)}
              </button>
            )}
            <button
              type="button"
              className={s.credit > 0 && r.eligible ? styles.btnSecondary : styles.btnPrimary}
              disabled={busy}
              onClick={() => onSubmit('CARRY_FORWARD')}
            >
              <FileCheck2 size={14} aria-hidden />
              {s.credit > 0 ? (r.eligible ? 'Carry forward' : `File return · carry ${riel(s.credit)} forward`) : 'File return'}
            </button>
          </div>
        )}
        {pack}
      </section>
    );
  }

  const refund = f.choice === 'REFUND';
  const left = workingDaysUntil(f.decisionDue);
  return (
    <section className={c.panel} aria-label="Filed">
      <div>
        <h2 className={c.panelTitle}>{refund ? 'Refund claim submitted' : 'Return filed'}</h2>
        <p className={c.panelNote}>Simulated: the CamDX sandbox is read-only, so nothing reached GDT.</p>
      </div>
      {refund ? (
        <ol className={c.timeline}>
          <li className={c.timelineDone}>
            <b>Prepared</b> {f.lines.length} line(s) in Box 20, each checked through CamDX
          </li>
          <li className={c.timelineDone}>
            <b>Submitted</b> {stamp(f.filedAt)} · reference <code>{f.reference}</code>
          </li>
          <li className={c.timelineDone}>
            <b>GDT cross-check</b> {f.lines.filter((l) => l.result === 'accepted').length} of {f.lines.length} matched to
            a supplier declaration
          </li>
          <li>
            <b>Decision</b> expected by {day(f.decisionDue)}
            {left !== null ? ` · ${left} working day${left === 1 ? '' : 's'} left` : ''}
          </li>
        </ol>
      ) : (
        <p className={c.panelNote}>{f.result?.message}</p>
      )}
      {refund && f.lines.length > 0 && (
        <ul className={c.results}>
          {f.lines.map((l) => (
            <li key={l.receiptId}>
              <CheckCircle2 size={13} aria-hidden className={c.checkOk} />
              <span>
                <b>{l.ref}</b> {l.supplier} · {riel(l.vat)}
              </span>
            </li>
          ))}
        </ul>
      )}
      {f.result && f.result.held.length > 0 && (
        <p className={c.panelNote}>
          {f.result.held.length} line(s) held back ({riel(f.result.held.reduce((a, h) => a + h.vat, 0))} VAT): fix them
          and claim them in a later month.
        </p>
      )}
      <div className={c.fileButtons}>
        {pack}
        {canEdit && (
          <button type="button" className={c.revoke} disabled={busy} onClick={onWithdraw}>
            <Undo2 size={14} aria-hidden /> Withdraw
          </button>
        )}
      </div>
    </section>
  );
}

/** When the business may ask for a refund: exporters and QIPs any month, others after 3+ months of credit. */
function RefundRule({
  data,
  canEdit,
  busy,
  onBasis,
}: {
  data: VatResponse;
  canEdit: boolean;
  busy: boolean;
  onBasis: (basis: VatRefundBasis | null) => void;
}) {
  const r = data.refund;
  const months = Array.from({ length: r.monthsNeeded }, (_, i) => i + 1);
  return (
    <div className={c.refundRule}>
      {!r.basis && (
        <div className={c.monthDots} aria-label={`Credit month ${r.creditMonths} of ${r.monthsNeeded}`}>
          {months.map((m) => (
            <span key={m} className={`${c.monthDot} ${m <= r.creditMonths ? c.monthDotOn : ''}`} />
          ))}
          <span className={c.monthDotsLabel}>
            {Math.min(r.creditMonths, 99)} month{r.creditMonths === 1 ? '' : 's'} of credit in a row
          </span>
        </div>
      )}
      <p className={`${c.panelNote} ${r.eligible ? c.ruleOk : ''}`}>{r.reason}</p>
      <label className={c.basisPick}>
        May ask for a refund any month as
        <select
          className={c.input}
          value={r.basis ?? ''}
          disabled={!canEdit || busy || !!data.filed}
          onChange={(e) => onBasis((e.target.value || null) as VatRefundBasis | null)}
        >
          <option value="">Neither: after 3+ months of credit</option>
          {(Object.keys(data.bases) as VatRefundBasis[]).map((k) => (
            <option key={k} value={k}>
              {data.bases[k]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}

const EVIDENCE = [
  ['tin', 'TIN active'],
  ['invoice', 'e-invoice'],
  ['amounts', 'amounts'],
  ['declared', 'supplier declared'],
  ['patent', 'patent'],
] as const;

/** For GDT's officer: what Komnottra already matched, so the desk review only has what's left. */
function PreReview({ data }: { data: VatResponse }) {
  const p = data.preReview;
  return (
    <section className={c.panel} aria-label="Pre-review for GDT">
      <div>
        <h2 className={c.panelTitle}>
          <ShieldCheck size={16} aria-hidden className={c.checkOk} /> Pre-review for GDT
        </h2>
        <p className={c.panelNote}>
          What GDT&apos;s officer would check by hand, already matched against GDT&apos;s own records. It goes in the
          refund pack.
        </p>
      </div>
      <div className={c.reviewStats}>
        <div>
          <b>
            {p.matched} of {p.claimed}
          </b>
          <span>claimed invoices matched on all five checks</span>
        </div>
        <div>
          <b>{p.manual}</b>
          <span>left for manual review</span>
        </div>
        <div>
          <b>{p.heldBack.count}</b>
          <span>stopped before filing ({riel(p.heldBack.vat)} VAT)</span>
        </div>
      </div>
      {p.items.length > 0 && (
        <ul className={c.results}>
          {p.items.map((i) => (
            <li key={i.ref}>
              <CheckCircle2 size={13} aria-hidden className={c.checkOk} />
              <span>
                <b>{i.ref}</b> {i.supplier} ({i.tin}) · {riel(i.vat)}
                <span className={c.evidence}>
                  {EVIDENCE.filter(([k]) => i.evidence[k]).map(([k, label]) => (
                    <span key={k} title={i.evidence[k]}>
                      ✓ {label}
                    </span>
                  ))}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <p className={c.panelNote}>
        {p.checksRun} checks from {p.sources.length} CamDX source{p.sources.length === 1 ? '' : 's'}, each with its
        request ID in the pack so GDT can re-run it. Left for GDT: the refund bank account, and customs papers for
        imports or exports.
      </p>
    </section>
  );
}
