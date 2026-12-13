'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Camera,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Download,
  Eye,
  FileCheck2,
  FileSpreadsheet,
  Hourglass,
  Loader2,
  Pencil,
  Send,
  ShieldCheck,
  Undo2,
  Wrench,
} from 'lucide-react';
import { useFileVat, useSetFixedAsset, useVat, useWithdrawVat } from '@/hooks/useCamdxData';
import { useReceiptList } from '@/hooks/useReceipts';
import { useConfirm } from '@/context/ConfirmContext';
import { useUI } from '@/context/UIContext';
import styles from '@/styles/dashboard.module.css';
import c from './Camdx.module.css';
import { day, month, Problem, riel, stamp } from './format';
import { FormPreview } from './FormPreview';
import { RefundTracker } from './RefundTracker';
import type { VatBox, VatCheck, VatLine, VatResponse } from './types';

const CHECK_ICON = { ok: CheckCircle2, warn: AlertTriangle, fail: CircleSlash, info: CheckCircle2 } as const;
const CHECK_CLASS = { ok: c.checkOk, warn: c.checkWarn, fail: c.checkFail, info: c.checkOk } as const;
/** Where each check's answer came from, in words a business owner knows. */
const SOURCE: Record<string, string> = {
  MEF: 'GDT records',
  MOC: 'Ministry of Commerce',
  MOP: 'Ministry of Planning',
  Komnottra: 'Komnottra',
};

/** Box amounts as on Form VAT 200: an empty box reads NIL. */
const boxValue = (n: number | undefined) => (n ? riel(n) : 'NIL');

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** The one thing wrong with a line, in plain words, and what to do about it. */
function problem(line: VatLine): string {
  const bad = line.checks.find((k) => k.level === 'fail') ?? line.checks.find((k) => k.level === 'warn');
  if (!bad) return '';
  const msg = bad.message;
  switch (bad.code) {
    case 'tin':
      if (/No seller TIN/.test(msg)) return 'The receipt has no seller TIN. Ask the seller for a tax invoice that shows it.';
      if (bad.level === 'fail') return "This seller's tax registration isn't active, so its VAT can't be claimed.";
      return 'GDT doesn’t know this TIN. Check it is typed exactly as printed on the receipt.';
    case 'name':
      return `The shop name doesn't match the name registered for this TIN${
        line.supplier.officialName ? ` (“${line.supplier.officialName}”)` : ''
      }. Check the name on the receipt.`;
    case 'invoice':
      if (/not a tax invoice/.test(msg))
        return 'This is a payment receipt or order, not the tax invoice. Scan the seller’s tax invoice instead.';
      if (bad.level === 'fail') return 'GDT says this invoice was cancelled or rejected, so it can’t be claimed.';
      if (/still/.test(msg)) return 'GDT hasn’t verified this invoice yet. Check again in a few days.';
      return 'GDT has no record of this invoice. Check the invoice number, or ask the seller to register it with GDT.';
    case 'amounts':
      return 'The amounts don’t match GDT’s copy of the invoice. Check the total and the VAT on the receipt.';
    case 'declared':
      return 'The seller hasn’t reported this sale to GDT yet. Ask them to include it in their VAT return.';
    case 'patent':
      return 'The seller had no valid business patent on that date. Ask them about it before you claim.';
    case 'document':
      if (/No VAT/.test(msg)) return 'No VAT on this purchase, so there is nothing to claim.';
      if (/simple receipt/.test(msg)) return 'This is a simple receipt, not a tax invoice. Ask the seller for a tax invoice.';
      return 'The invoice number is missing. Add it from the receipt.';
    case 'duplicate':
      return 'This invoice is already in your books. Delete this copy.';
    case 'month':
      return `GDT's invoice is dated in another month. Claim it in that month's return.`;
    default:
      return msg;
  }
}

/**
 * VAT refund, in three steps a business owner can follow: check the receipts, see the result,
 * file. Each purchase is checked against GDT and MOC records through CamDX; the tax-form detail
 * (box by box, GDT's pre-review) stays folded away for whoever wants it.
 */
export function VatTab({ canEdit }: { canEdit: boolean }) {
  const [period, setPeriod] = useState<string | null>(null);
  const { data, error, isLoading, isFetching, refetch } = useVat(period);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [showForm, setShowForm] = useState(false);
  // Play the GDT cross-check step by step right after a refund is asked (not on later visits).
  const [justAsked, setJustAsked] = useState<string | null>(null);
  const fileVat = useFileVat();
  const withdraw = useWithdrawVat();
  const setFixed = useSetFixedAsset();
  const confirm = useConfirm();
  const receipts = useReceiptList();
  const { editingReceipt, handleOpenEditReceipt } = useUI();
  const router = useRouter();

  // After a receipt is fixed in the editor, check the month again.
  const wasEditing = useRef(false);
  useEffect(() => {
    if (wasEditing.current && !editingReceipt) refetch();
    wasEditing.current = !!editingReceipt;
  }, [editingReceipt, refetch]);

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Checking your receipts with GDT records…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not reach CamDX.'} />;

  const s = data.summary;
  const filed = data.filed;
  const editable = canEdit && !filed;
  const openReceipt = (id: string) => {
    const r = receipts.find((x) => x.id === id);
    if (r) handleOpenEditReceipt(r);
    else router.push('/archive');
  };

  const submit = async (choice: 'REFUND' | 'CARRY_FORWARD') => {
    const refund = choice === 'REFUND';
    const ok = await confirm({
      title: refund ? `Ask GDT to pay back ${riel(s.credit)}?` : `File the ${month(data.period)} return?`,
      message: refund
        ? `${data.preReview.claimed === 1 ? '1 receipt goes' : `${data.preReview.claimed} receipts go`} in the claim (box 17), each already matched to GDT's records. Make sure the form is signed and stamped. This is a simulation: nothing is sent to GDT.`
        : s.credit > 0
          ? `${riel(s.credit)} is kept for you and used in next month's return. This is a simulation: nothing is sent to GDT.`
          : `${riel(s.toPay)} of VAT to pay. This is a simulation: nothing is sent to GDT.`,
      confirmLabel: refund ? 'Ask for the refund' : 'File return',
    });
    if (!ok) return;
    setNotice(null);
    fileVat.mutate(
      { period: data.period, choice },
      {
        onSuccess: (res) => {
          if (refund) {
            setJustAsked(data.period);
            setNotice(null);
          } else setNotice({ ok: true, text: res.message });
          setShowForm(false);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        onError: (e) => {
          setShowForm(false);
          setNotice({ ok: false, text: (e as Error).message });
        },
      }
    );
  };

  const undo = async () => {
    const ok = await confirm({
      title: 'Withdraw this filing?',
      message: 'The receipts can be changed again, and you can file again.',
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

  const showFirstFix = () => {
    const el = document.querySelector<HTMLElement>('[data-line-status="fix"], [data-line-status="wait"]');
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el?.focus({ preventScroll: true });
  };

  return (
    <>
      <div className={c.vatHead}>
        <p className={c.company}>
          <b>{data.enterprise.name || data.company.name}</b> · TIN {data.company.tin}
        </p>
        <label className={c.monthPick}>
          Month
          <select
            className={c.input}
            value={data.period}
            onChange={(e) => {
              setNotice(null);
              setShowForm(false);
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
        <FormPreview
          period={data.period}
          canEdit={canEdit}
          onClose={() => setShowForm(false)}
          vat={data}
          busy={fileVat.isPending}
          onSubmit={submit}
        />
      ) : (
        <div className={c.vatFlow}>
          {filed?.choice === 'REFUND' ? (
            <RefundTracker key={filed.id} filed={filed} animate={justAsked === data.period} />
          ) : (
            <NextStep data={data} onShowFix={showFirstFix} onPreview={() => setShowForm(true)} />
          )}

          {notice && (
            <div className={`${styles.noticeBox} ${notice.ok ? styles.noticeBoxSuccess : styles.noticeBoxError}`} role="status">
              {notice.text}
            </div>
          )}

          <Step n={1} title="Check your receipts" done={data.lines.length > 0 && data.lines.every((l) => l.status !== 'fix' && (l.status !== 'ok' || l.counts))}>
            <Receipts
              data={data}
              editable={editable}
              onFix={openReceipt}
              onFixed={(receiptId, fixedAsset) => setFixed.mutate({ receiptId, fixedAsset })}
            />
          </Step>

          <Step n={2} title="Your result" done={false}>
            <Result data={data} />
          </Step>

          <Step n={3} title={filed ? (filed.choice === 'REFUND' ? 'Refund asked' : 'Filed') : 'File'} done={!!filed}>
            <Filing
              data={data}
              canEdit={canEdit}
              busy={fileVat.isPending || withdraw.isPending}
              onSubmit={submit}
              onWithdraw={undo}
              onPreview={() => setShowForm(true)}
            />
          </Step>

          <p className={c.disclaimer}>
            Komnottra prepares your VAT records; GDT decides what is refunded. {data.simulated.join(' ')}
          </p>
        </div>
      )}
    </>
  );
}

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: React.ReactNode }) {
  return (
    <section className={c.step} aria-labelledby={`vat-step-${n}`}>
      <h2 className={c.stepTitle} id={`vat-step-${n}`}>
        <span className={`${c.stepNo} ${done ? c.stepNoDone : ''}`} aria-hidden>
          {done ? <CheckCircle2 size={16} /> : n}
        </span>
        {title}
      </h2>
      {children}
    </section>
  );
}

/** What to do next, always one thing. */
function NextStep({ data, onShowFix, onPreview }: { data: VatResponse; onShowFix: () => void; onPreview: () => void }) {
  const s = data.summary;
  const waiting = data.lines.filter((l) => l.approval === 'PENDING' && l.status !== 'no').length;
  let text: React.ReactNode;
  let action: React.ReactNode = null;
  let tone = c.nextTodo;

  if (data.filed) {
    tone = c.nextDone;
    text =
      data.filed.choice === 'REFUND' ? (
        <>
          <b>Refund asked.</b> GDT decides by {day(data.filed.decisionDue)}. Nothing else to do for {month(data.period)}.
        </>
      ) : (
        <>
          <b>Return filed.</b> Nothing else to do for {month(data.period)}.
        </>
      );
  } else if (data.lines.length === 0) {
    text = (
      <>
        <b>Start by scanning your purchase receipts for {month(data.period)}.</b> Komnottra checks each one with GDT.
      </>
    );
    action = (
      <Link href="/scan" className={styles.btnPrimary}>
        <Camera size={14} aria-hidden /> Scan receipt
      </Link>
    );
  } else if (waiting > 0) {
    text = (
      <>
        <b>{plural(waiting, 'receipt is', 'receipts are')} waiting for approval.</b> Only approved receipts can be
        claimed.
      </>
    );
    action = (
      <Link href="/approvals" className={styles.btnPrimary}>
        Open Approvals <ArrowRight size={14} aria-hidden />
      </Link>
    );
  } else if (s.lines.fix > 0) {
    text = (
      <>
        <b>{plural(s.lines.fix, 'receipt needs', 'receipts need')} fixing.</b>{' '}
        {s.claimable > 0 ? `You can claim ${riel(s.claimable)} now; fix them to claim ${riel(s.toFix)} more.` : `Fix them to claim ${riel(s.toFix)}.`}{' '}
        Or file without them and claim them later.
      </>
    );
    action = (
      <button type="button" className={styles.btnPrimary} onClick={onShowFix}>
        <Wrench size={14} aria-hidden /> Show me what to fix
      </button>
    );
  } else {
    tone = c.nextReady;
    text = (
      <>
        <b>Everything is checked.</b> Look over the form, then file it by {day(data.dueDate)}.
      </>
    );
    action = (
      <button type="button" className={styles.btnPrimary} onClick={onPreview}>
        <Eye size={14} aria-hidden /> Preview the form
      </button>
    );
  }

  return (
    <div className={`${c.next} ${tone}`} role="status">
      <div className={c.nextMain}>
        <span className={c.nextLabel}>Next</span>
        <p>{text}</p>
        {data.reminders.map((r) => (
          <p key={r.message} className={`${c.nextDue} ${r.level === 'urgent' ? c.nextUrgent : ''}`}>
            <BellRing size={13} aria-hidden /> {r.message}
          </p>
        ))}
      </div>
      {action}
    </div>
  );
}

/** Step 1: receipts that need something first, then the claimable ones, then those with nothing to claim. */
function Receipts({
  data,
  editable,
  onFix,
  onFixed,
}: {
  data: VatResponse;
  editable: boolean;
  onFix: (receiptId: string) => void;
  onFixed: (receiptId: string, value: boolean) => void;
}) {
  if (data.lines.length === 0) {
    return <p className={c.stepNote}>No purchase receipts for {month(data.period)} yet.</p>;
  }
  const claimable = data.lines.filter((l) => l.status === 'ok' && l.counts);
  const notClaimable = data.lines.length - claimable.length;

  return (
    <>
      <p className={c.tally}>
        <span className={`${c.chip} ${c.chipOk}`}>
          <CheckCircle2 size={11} aria-hidden /> {claimable.length} claimable
        </span>
        <span className={`${c.chip} ${notClaimable ? c.chipBad : ''}`}>
          <CircleSlash size={11} aria-hidden /> {notClaimable} not claimable
        </span>
        <span className={c.tallyNote}>
          Every receipt scanned and sent for approval this month, checked against GDT and Ministry of Commerce records.
        </span>
      </p>
      <ul className={c.lineList} aria-label="Receipts this month">
        {data.lines.map((l) => (
          <Line key={l.receiptId} line={l} editable={editable} onFix={onFix} onFixed={onFixed} />
        ))}
      </ul>
    </>
  );
}

function Line({
  line: l,
  editable,
  onFix,
  onFixed,
}: {
  line: VatLine;
  editable: boolean;
  onFix: (receiptId: string) => void;
  onFixed: (receiptId: string, value: boolean) => void;
}) {
  const [open, setOpen] = useState(false);
  const waiting = l.status === 'ok' && !l.counts;
  const good = l.status === 'ok' && l.counts;
  const kind = waiting ? 'wait' : l.status;
  const Icon = good ? CheckCircle2 : waiting ? Hourglass : CircleSlash;
  const why = good
    ? `${riel(l.vat)} of VAT goes in your claim.`
    : waiting
      ? 'Waiting for approval. Only approved receipts can be claimed.'
      : problem(l);

  return (
    <li className={`${c.line} ${good ? c.lineGood : c.lineBad}`} data-line-status={kind} tabIndex={-1}>
      <span className={`${c.lineIcon} ${good ? c.lineIconOk : c.lineIconBad}`} aria-hidden>
        <Icon size={15} />
      </span>
      <div className={c.lineMain}>
        <div className={c.lineTop}>
          <span className={c.lineName}>{l.supplier.officialName || l.supplier.name || 'No shop name'}</span>
          <span className={c.lineVat}>{l.vat ? `${riel(l.vat)} VAT` : 'No VAT'}</span>
        </div>
        <div className={c.lineSub}>
          <span className={`${c.chip} ${good ? c.chipOk : c.chipBad}`}>
            {good ? 'Claimable' : waiting ? 'Not claimable yet' : 'Not claimable'}
          </span>
          {l.ref || 'No invoice number'} · {day(l.date) || l.date} · {riel(l.total)} total
        </div>
        <p className={c.lineWhy}>{why}</p>
        <div className={c.lineActions}>
          {waiting ? (
            <Link href="/approvals" className={c.lineBtn}>
              Approve <ArrowRight size={13} aria-hidden />
            </Link>
          ) : (
            !good &&
            editable &&
            (l.status === 'fix' ? (
              <button type="button" className={c.lineBtn} onClick={() => onFix(l.receiptId)}>
                <Pencil size={13} aria-hidden /> Fix receipt
              </button>
            ) : (
              <button type="button" className={c.lineLink} onClick={() => onFix(l.receiptId)}>
                <Pencil size={13} aria-hidden /> Open receipt
              </button>
            ))
          )}
          {good && (
            <label className={c.assetPick} title="Circled on Box 20 of the form, as GDT asks">
              <input
                type="checkbox"
                checked={l.fixedAsset}
                disabled={!editable}
                onChange={(e) => onFixed(l.receiptId, e.target.checked)}
              />
              Equipment the business keeps (fixed asset)
            </label>
          )}
          <button type="button" className={c.lineLink} aria-expanded={open} onClick={() => setOpen(!open)}>
            {open ? <ChevronDown size={13} aria-hidden /> : <ChevronRight size={13} aria-hidden />}
            {open ? 'Hide the checks' : 'See the checks'}
          </button>
        </div>
        {open && <Checks line={l} />}
      </div>
    </li>
  );
}

function Checks({ line }: { line: VatLine }) {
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
              <span className={c.checkSource}>{SOURCE[ck.source] ?? ck.source}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/** Step 2: what the month comes to, in a sentence, with the three numbers behind it. */
function Result({ data }: { data: VatResponse }) {
  const s = data.summary;
  const r = data.refund;
  const b = data.filed?.boxes ?? data.boxes;
  const paid = b['11'];
  const charged = b['15'];

  let sentence: React.ReactNode;
  if (s.credit > 0) {
    sentence = r.eligible ? (
      <>
        You paid <b>{riel(s.credit)}</b> more VAT on purchases than you charged on sales. You can ask GDT to pay it back,
        or keep it for next month.
      </>
    ) : (
      <>
        You paid <b>{riel(s.credit)}</b> more VAT on purchases than you charged on sales.{' '}
        <b>You can&apos;t ask for it back yet</b>
        {r.eligibleFrom ? `: you can from the ${month(r.eligibleFrom)} return` : ''}. Until then it is kept for you and
        moves to next month&apos;s return.
      </>
    );
  } else if (s.toPay > 0) {
    sentence = (
      <>
        You charged <b>{riel(s.toPay)}</b> more VAT on sales than you paid on purchases. Pay it to GDT by{' '}
        {day(data.dueDate)}.
      </>
    );
  } else {
    sentence = <>Nothing to pay and nothing to claim this month.</>;
  }

  return (
    <>
      <p className={c.resultText}>{sentence}</p>
      <div className={c.figures}>
        <div>
          <span>VAT you paid on purchases</span>
          <b>{riel(paid)}</b>
          <small>claimable receipts{b['05'] ? ` + ${riel(b['05'])} from last month` : ''} · box 11</small>
        </div>
        <div>
          <span>VAT you charged on sales</span>
          <b>{riel(charged)}</b>
          <small>from your sales reported to GDT · box 15</small>
        </div>
        <div className={s.credit > 0 ? c.figureGood : s.toPay > 0 ? c.figureBad : ''}>
          <span>{s.credit > 0 ? (r.eligible ? 'You can ask back' : 'Kept for next month') : s.toPay > 0 ? 'To pay' : 'Result'}</span>
          <b>{riel(s.credit > 0 ? s.credit : s.toPay)}</b>
          <small>{s.credit > 0 ? (r.eligible ? 'box 17 if you ask, else box 18' : 'box 18') : 'box 16'}</small>
        </div>
      </div>
      {s.credit > 0 && !r.basis && (
        <div className={c.monthDots} aria-label={`Month ${r.creditMonths} of ${r.monthsNeeded} with a credit`}>
          {Array.from({ length: r.monthsNeeded }, (_, i) => i + 1).map((m) => (
            <span key={m} className={`${c.monthDot} ${m <= r.creditMonths ? c.monthDotOn : ''}`} />
          ))}
          <span className={c.monthDotsLabel}>
            Month {Math.min(r.creditMonths, 99)} with a credit. Most businesses can ask for a refund from month{' '}
            {r.monthsNeeded}.
          </span>
        </div>
      )}
      <p className={c.stepNote}>
        {r.basis
          ? `As ${r.basis === 'QIP' ? 'a qualified investment project (QIP)' : 'an exporter'}, you can ask for a refund in any month with a credit. `
          : 'Exporters and qualified investment projects (QIP) can ask in any month. '}
        <Link href="/settings">Change this in Settings</Link>
      </p>
    </>
  );
}

/** Step 3: look over the form, download it to sign, then file (or see what was filed). */
function Filing({
  data,
  canEdit,
  busy,
  onSubmit,
  onWithdraw,
  onPreview,
}: {
  data: VatResponse;
  canEdit: boolean;
  busy: boolean;
  onSubmit: (choice: 'REFUND' | 'CARRY_FORWARD') => void;
  onWithdraw: () => void;
  onPreview: () => void;
}) {
  const s = data.summary;
  const r = data.refund;
  const f = data.filed;

  const papers = (
    <div className={c.fileButtons}>
      <button type="button" className={styles.btnSecondary} onClick={onPreview}>
        <Eye size={14} aria-hidden /> Preview &amp; edit the form
      </button>
      <a className={styles.btnSecondary} href={`/api/camdx/vat/${data.period}/form/pdf`} download>
        <Download size={14} aria-hidden /> Download form (PDF)
      </a>
    </div>
  );
  const more = (
    <>
      <details className={c.fold}>
        <summary>
          <ChevronRight size={14} aria-hidden className={c.foldIcon} /> The form box by box (for accountants)
        </summary>
        <FormBoxes data={data} />
      </details>
      <details className={c.fold}>
        <summary>
          <ChevronRight size={14} aria-hidden className={c.foldIcon} /> What GDT will see (pre-review) and the refund
          pack
        </summary>
        <PreReview data={data} />
      </details>
    </>
  );

  if (!f) {
    return (
      <>
        <ol className={c.howTo}>
          <li>Look over the form. You can change any box before you download it.</li>
          <li>Download it, sign it and stamp it with the company seal.</li>
          <li>
            File it on GDT&apos;s E-Filing by {day(data.dueDate)}
            {s.credit > 0 && r.eligible ? ', and say whether you want the refund now.' : '.'}
          </li>
        </ol>
        {papers}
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
              {s.credit > 0 ? (r.eligible ? 'Keep it for next month' : 'Mark as filed') : 'Mark as filed'}
            </button>
          </div>
        )}
        {more}
      </>
    );
  }

  return (
    <>
      <p className={c.stepNote}>
        {f.choice === 'REFUND'
          ? `Refund asked on ${stamp(f.filedAt)}: see where it stands at the top of the page.`
          : f.result?.message}{' '}
        Simulated: the CamDX sandbox is read-only, so nothing reached GDT. Withdraw to change the receipts or the form.
      </p>
      <div className={c.fileButtons}>
        <a className={styles.btnSecondary} href={`/api/camdx/vat/${data.period}/form/pdf`} download>
          <Download size={14} aria-hidden /> Download form (PDF)
        </a>
        <a className={styles.btnSecondary} href={`/api/camdx/vat/${data.period}/pack`} download>
          <FileSpreadsheet size={14} aria-hidden /> Refund pack (Excel)
        </a>
        {canEdit && (
          <button type="button" className={c.revoke} disabled={busy} onClick={onWithdraw}>
            <Undo2 size={14} aria-hidden /> Withdraw
          </button>
        )}
      </div>
      {more}
    </>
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
    <div className={c.foldBody}>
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
      <p className={c.stepNote}>
        Box 20 lists the {plural(data.summary.lines.ok, 'claimable receipt')}. Imports (09/10) and exports (13) need
        customs declarations, which aren&apos;t on CamDX.
      </p>
    </div>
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

const EVIDENCE = [
  ['tin', 'TIN active'],
  ['invoice', 'e-invoice'],
  ['amounts', 'amounts'],
  ['declared', 'seller declared it'],
  ['patent', 'patent'],
] as const;

/** For GDT's officer: what Komnottra already matched, so the desk review only has what's left. */
function PreReview({ data }: { data: VatResponse }) {
  const p = data.preReview;
  return (
    <div className={c.foldBody}>
      <p className={c.stepNote}>
        <ShieldCheck size={14} aria-hidden className={c.checkOk} style={{ verticalAlign: '-2px' }} /> The checks a GDT
        officer would do by hand, already done against GDT&apos;s own records. It goes in the refund pack.
      </p>
      <div className={c.reviewStats}>
        <div>
          <b>
            {p.matched} of {p.claimed}
          </b>
          <span>claimed receipts passed all five GDT checks</span>
        </div>
        <div>
          <b>{p.manual}</b>
          <span>left for GDT to check by hand</span>
        </div>
        <div>
          <b>{p.heldBack.count}</b>
          <span>kept out of the claim ({riel(p.heldBack.vat)} VAT)</span>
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
      <p className={c.stepNote}>
        {p.checksRun} checks from {p.sources.length} CamDX source{p.sources.length === 1 ? '' : 's'}, each with its
        request ID so GDT can re-run it.
      </p>
      <a className={styles.btnSecondary} href={`/api/camdx/vat/${data.period}/pack`} download style={{ width: 'fit-content' }}>
        <FileSpreadsheet size={14} aria-hidden /> Refund pack (Excel)
      </a>
    </div>
  );
}
