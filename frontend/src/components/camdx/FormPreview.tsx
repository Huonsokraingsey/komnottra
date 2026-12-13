'use client';

import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  CircleSlash,
  Download,
  Info,
  Loader2,
  PencilLine,
  FileCheck2,
  RotateCcw,
  Save,
  Send,
  X,
} from 'lucide-react';
import { useSaveVatForm, useVatForm } from '@/hooks/useCamdxData';
import { useConfirm } from '@/context/ConfirmContext';
import styles from '@/styles/dashboard.module.css';
import c from './Camdx.module.css';
import f from './FormPreview.module.css';
import { day, month, Problem, riel } from './format';
import type { VatForm, VatFormCheck, VatFormField, VatResponse } from './types';

const FONT_FAMILY = '"Times New Roman", Times, serif';
const WEIGHT = { r: '400', b: '700', i: '400' } as const;
const LEVEL = {
  error: { icon: CircleSlash, cls: f.checkError, label: 'Fix before filing' },
  warning: { icon: AlertTriangle, cls: f.checkWarning, label: 'Check' },
  info: { icon: Info, cls: f.checkInfo, label: 'Note' },
} as const;

/** '10,000', 'NIL' or '' → a number, like the backend's vat_form.number. */
function toNumber(text: string | undefined): number {
  const s = String(text ?? '')
    .trim()
    .toUpperCase()
    .replace(/[,\s៛]/g, '')
    .replace('KHR', '');
  if (!s || s === 'NIL' || s === '-' || s === '–') return 0;
  const n = Number(s);
  return Number.isFinite(n) ? n : 0;
}

const amount = (n: number) => (n ? Math.round(n).toLocaleString('en-US') : 'NIL');

let canvas: HTMLCanvasElement | null = null;
/** Text width in points, to shrink long values into their space as the PDF does. */
function measure(text: string, font: VatFormField['font'], size: number): number {
  if (typeof document === 'undefined') return 0;
  canvas = canvas || document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return 0;
  ctx.font = `${font === 'i' ? 'italic ' : ''}${WEIGHT[font]} ${size}px ${FONT_FAMILY}`;
  return ctx.measureText(text).width;
}

function fitted(field: VatFormField, value: string): number {
  let size = field.size;
  if (field.maxW) {
    while (size > 4.5 && measure(value, field.font, size) > field.maxW) size -= 0.25;
  }
  return size;
}

/**
 * Form VAT 200 as it will print: the template pages with every value in place. The owner
 * can edit any field before filing; the checks say what doesn't add up.
 */
export function FormPreview({
  period,
  canEdit,
  onClose,
  vat,
  busy,
  onSubmit,
}: {
  period: string;
  canEdit: boolean;
  onClose: () => void;
  /** The month's VAT view: the credit and whether a refund may be asked. */
  vat: VatResponse;
  busy: boolean;
  onSubmit: (choice: 'REFUND' | 'CARRY_FORWARD') => void;
}) {
  const { data, error, isLoading } = useVatForm(period);
  const save = useSaveVatForm(period);
  const confirm = useConfirm();
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const [focus, setFocus] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const sheets = useRef<HTMLDivElement>(null);

  const editing = draft !== null;
  const fields = useMemo(() => draft ?? data?.fields ?? {}, [draft, data]);
  const dirty = !!(draft && data && Object.keys(draft).some((k) => draft[k] !== (data.fields[k] ?? '')));

  const totals = useMemo(() => {
    const sum = (table: string, col: string) =>
      Object.entries(fields)
        .filter(([k]) => new RegExp(`^${table}_\\d+_${col}$`).test(k))
        .reduce((a, [, v]) => a + toNumber(v), 0);
    return {
      b20_value: sum('b20', 'value'),
      b21_value: sum('b21', 'value'),
      b22_gvalue: sum('b22', 'gvalue'),
      b22_svalue: sum('b22', 'svalue'),
    };
  }, [fields]);

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Filling in Form VAT 200…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not build the form.'} />;

  const errorKeys = new Set(data.checks.filter((x) => x.level !== 'info' && x.field).map((x) => x.field as string));
  const edited = new Set(
    editing ? Object.keys(fields).filter((k) => fields[k] !== (data.defaults[k] ?? '')) : data.edited
  );

  const startEdit = () => {
    setNotice(null);
    setDraft({ ...data.fields });
  };
  const cancel = async () => {
    if (dirty) {
      const ok = await confirm({
        title: 'Discard your changes?',
        message: 'The form goes back to how it was last saved.',
        confirmLabel: 'Discard',
        tone: 'danger',
      });
      if (!ok) return;
    }
    setDraft(null);
  };
  const submit = (values: Record<string, string>) => {
    setNotice(null);
    save.mutate(values, {
      onSuccess: (res) => {
        setDraft(null);
        setNotice({ ok: true, text: res.message });
      },
      onError: (e) => setNotice({ ok: false, text: (e as Error).message }),
    });
  };
  const reset = async () => {
    const ok = await confirm({
      title: "Go back to Komnottra's figures?",
      message: `Your ${data.edited.length} change(s) to this month's form are removed.`,
      confirmLabel: 'Reset',
      tone: 'danger',
    });
    if (ok) submit({});
  };
  const jump = (key: string | null) => {
    if (!key) return;
    setFocus(key);
    const found = sheets.current?.querySelector<HTMLElement>(`[data-key="${key}"]`);
    // A value's wrapper has no box of its own (display: contents): scroll to the text inside it.
    const el =
      found && getComputedStyle(found).display === 'contents' ? (found.firstElementChild as HTMLElement) : found;
    el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    if (el instanceof HTMLInputElement) el.focus({ preventScroll: true });
  };

  const counts = { error: 0, warning: 0, info: 0 };
  data.checks.forEach((x) => (counts[x.level] += 1));

  return (
    <div className={f.wrap}>
      <div className={f.toolbar}>
        <button type="button" className={f.back} onClick={() => (dirty ? cancel().then(onClose) : onClose())}>
          <ArrowLeft size={14} aria-hidden /> Back to the checks
        </button>
        <div className={f.title}>
          <h2 className={c.panelTitle}>Form VAT 200 · {month(period)}</h2>
          <p className={c.panelNote}>
            {data.locked
              ? 'As filed. Withdraw the return to change it.'
              : data.choice === 'REFUND'
                ? 'Refund claim (box 17).'
                : 'Credit carried forward (box 18).'}{' '}
            {data.edited.length > 0 && !editing
              ? `${data.edited.length} field(s) changed from Komnottra's figures.`
              : ''}
          </p>
        </div>
        <div className={c.fileButtons}>
          {editing ? (
            <>
              <button
                type="button"
                className={styles.btnPrimary}
                disabled={save.isPending || !dirty}
                onClick={() => submit(fields)}
              >
                {save.isPending ? (
                  <Loader2 size={14} className={styles.spin} aria-hidden />
                ) : (
                  <Save size={14} aria-hidden />
                )}
                Save changes
              </button>
              <button type="button" className={styles.btnSecondary} disabled={save.isPending} onClick={cancel}>
                <X size={14} aria-hidden /> Cancel
              </button>
            </>
          ) : (
            <>
              {canEdit && !data.locked && (
                <button type="button" className={styles.btnSecondary} onClick={startEdit}>
                  <PencilLine size={14} aria-hidden /> Edit form
                </button>
              )}
              {canEdit && !data.locked && data.edited.length > 0 && (
                <button type="button" className={styles.btnSecondary} disabled={save.isPending} onClick={reset}>
                  <RotateCcw size={14} aria-hidden /> Reset
                </button>
              )}
              <a className={styles.btnPrimary} href={`/api/camdx/vat/${period}/form/pdf`} download={data.filename}>
                <Download size={14} aria-hidden /> Download PDF
              </a>
            </>
          )}
        </div>
      </div>

      {notice && (
        <div
          className={`${styles.noticeBox} ${notice.ok ? styles.noticeBoxSuccess : styles.noticeBoxError}`}
          role="status"
        >
          {notice.text}
        </div>
      )}

      <section className={f.checks} aria-label="Checks on the form">
        <div className={f.checksHead}>
          {counts.error + counts.warning === 0 ? (
            <span className={f.allGood}>
              <CheckCircle2 size={15} aria-hidden /> The form adds up: boxes, annexes and the refund rule agree.
            </span>
          ) : (
            <span>
              <b>{counts.error}</b> to fix · <b>{counts.warning}</b> to check
            </span>
          )}
          {editing && <span className={c.panelNote}>Checks update when you save.</span>}
        </div>
        {data.checks.length > 0 && (
          <ul className={f.checkList}>
            {data.checks.map((x: VatFormCheck, i) => {
              const L = LEVEL[x.level];
              return (
                <li key={i} className={L.cls}>
                  <L.icon size={14} aria-hidden />
                  <span>{x.message}</span>
                  {x.field && (
                    <button type="button" className={f.show} onClick={() => jump(x.field)}>
                      Show
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <div className={f.sheets} ref={sheets}>
        {data.pageImages.map((src, page) => (
          <Sheet
            key={page}
            form={data}
            page={page}
            src={src}
            fields={fields}
            totals={totals}
            editing={editing}
            edited={edited}
            problems={errorKeys}
            focus={focus}
            onChange={(key, value) => setDraft((d) => ({ ...(d ?? data.fields), [key]: value }))}
          />
        ))}
      </div>
      {canEdit && (
        <AskForRefund
          vat={vat}
          period={period}
          filename={data.filename}
          locked={data.locked}
          editing={editing}
          problems={counts.error}
          busy={busy}
          onSubmit={onSubmit}
        />
      )}
      <p className={c.disclaimer}>
        Check every figure, then print, sign and stamp the form and file it with GDT, with the refund pack if you ask
        for a refund. Komnottra prepares it from CamDX records; GDT decides.
      </p>
    </div>
  );
}

/** After reviewing the form: ask GDT for the refund (when the rule allows), or file and keep the credit. */
function AskForRefund({
  vat,
  period,
  filename,
  locked,
  editing,
  problems,
  busy,
  onSubmit,
}: {
  vat: VatResponse;
  period: string;
  filename: string;
  locked: boolean;
  editing: boolean;
  problems: number;
  busy: boolean;
  onSubmit: (choice: 'REFUND' | 'CARRY_FORWARD') => void;
}) {
  const s = vat.summary;
  const r = vat.refund;
  const filed = vat.filed;

  if (locked && filed) {
    return (
      <section className={f.finish} aria-label="Filed">
        <h3 className={f.finishTitle}>
          <CheckCircle2 size={18} aria-hidden className={c.checkOk} />
          {filed.choice === 'REFUND' ? 'Refund asked' : 'Return filed'}
        </h3>
        <p className={f.finishText}>
          {filed.choice === 'REFUND'
            ? `Reference ${filed.reference}. GDT decides by ${day(filed.decisionDue)}.`
            : 'Nothing else to do for this month.'}{' '}
          Simulated: nothing was sent to GDT.
        </p>
      </section>
    );
  }

  const canAsk = s.credit > 0 && r.eligible;
  const blocked = editing
    ? 'Save or cancel your changes first.'
    : problems > 0
      ? `Fix the ${problems} problem${problems === 1 ? '' : 's'} at the top of the form first.`
      : '';

  let text: string;
  if (canAsk) {
    text = `You can ask GDT to pay back ${riel(s.credit)} (box 17). Before you ask: download the form, sign it and stamp it with the company seal. The refund pack goes with it.`;
  } else if (s.credit > 0) {
    text = `You can't ask for your ${riel(s.credit)} back yet${r.eligibleFrom ? `: you can from the ${month(r.eligibleFrom)} return` : ''}. File this return, and the credit is kept for next month (box 18).`;
  } else if (s.toPay > 0) {
    text = `Nothing to refund: you have ${riel(s.toPay)} of VAT to pay (box 16). File the return and pay by ${day(vat.dueDate)}.`;
  } else {
    text = 'Nothing to refund this month. File the return to finish the month.';
  }

  return (
    <section className={f.finish} aria-label="Ask for a refund">
      <h3 className={f.finishTitle}>
        <Send size={17} aria-hidden /> {canAsk ? 'Ask GDT for your refund' : 'Ask for a refund'}
      </h3>
      <p className={f.finishText}>{text}</p>
      {blocked && (
        <p className={f.finishBlocked}>
          <AlertTriangle size={14} aria-hidden /> {blocked}
        </p>
      )}
      <div className={c.fileButtons}>
        <button
          type="button"
          className={canAsk ? styles.btnPrimary : styles.btnSecondary}
          disabled={!canAsk || !!blocked || busy}
          title={canAsk ? undefined : 'Not allowed this month'}
          onClick={() => onSubmit('REFUND')}
        >
          {busy ? <Loader2 size={14} className={styles.spin} aria-hidden /> : <Send size={14} aria-hidden />}
          Ask for a refund{s.credit > 0 ? ` · ${riel(s.credit)}` : ''}
        </button>
        <button
          type="button"
          className={canAsk ? styles.btnSecondary : styles.btnPrimary}
          disabled={!!blocked || busy}
          onClick={() => onSubmit('CARRY_FORWARD')}
        >
          <FileCheck2 size={14} aria-hidden /> {s.credit > 0 ? 'File and keep it for next month' : 'Mark as filed'}
        </button>
        <a className={styles.btnSecondary} href={`/api/camdx/vat/${period}/form/pdf`} download={filename}>
          <Download size={14} aria-hidden /> Download PDF
        </a>
      </div>
    </section>
  );
}

function Sheet({
  form,
  page,
  src,
  fields,
  totals,
  editing,
  edited,
  problems,
  focus,
  onChange,
}: {
  form: VatForm;
  page: number;
  src: string;
  fields: Record<string, string>;
  totals: Record<string, number>;
  editing: boolean;
  edited: Set<string>;
  problems: Set<string>;
  focus: string | null;
  onChange: (key: string, value: string) => void;
}) {
  const { width: W, height: H } = form.size;
  const px = (x: number) => `${(x / W) * 100}%`;
  const py = (y: number) => `${(y / H) * 100}%`;
  const fs = (size: number) => `${(size / W) * 100}cqw`;
  const last = page === form.pages - 1;
  const fieldsHere = form.layout.filter((x) => x.page === page);

  const text = (
    key: string,
    value: string,
    x: number,
    y: number,
    size: number,
    font: VatFormField['font'],
    align: string
  ) => {
    const style: React.CSSProperties = {
      top: py(y - size * 0.86),
      fontSize: fs(size),
      fontWeight: WEIGHT[font],
      fontStyle: font === 'i' ? 'italic' : 'normal',
      color: form.ink,
    };
    if (align === 'right') style.right = px(W - x);
    else style.left = px(x);
    if (align === 'center') style.transform = 'translateX(-50%)';
    return (
      <span key={key} className={f.value} style={style}>
        {value}
      </span>
    );
  };

  return (
    <div className={f.sheet} aria-label={page === 0 ? 'Form VAT 200, page 1' : `Annex sheet ${page}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt="" className={f.page} draggable={false} />
      {fieldsHere.map((fd) => {
        const value = fields[fd.key] ?? '';
        const mark = `${edited.has(fd.key) ? f.edited : ''} ${problems.has(fd.key) ? f.problem : ''} ${
          focus === fd.key ? f.focused : ''
        }`;
        if (fd.kind === 'circle') {
          const cx = fd.x;
          const cy = fd.y;
          if (editing) {
            return (
              <input
                key={fd.key}
                data-key={fd.key}
                type="checkbox"
                className={`${f.circleBox} ${mark}`}
                style={{
                  left: px(cx - 6),
                  top: py(cy - 6),
                  width: px(12),
                  height: py(12),
                }}
                checked={value === '1'}
                aria-label={fd.label}
                title="Fixed asset: the form circles its No."
                onChange={(e) => onChange(fd.key, e.target.checked ? '1' : '')}
              />
            );
          }
          return value === '1' ? (
            <span
              key={fd.key}
              data-key={fd.key}
              className={`${f.circle} ${mark}`}
              style={{
                left: px(cx - 6),
                top: py(cy - 6),
                width: px(12),
                height: py(12),
                borderColor: form.ink,
              }}
            />
          ) : null;
        }

        const span = fd.kind === 'cells' && fd.cells ? [fd.cells[0], fd.cells[fd.cells.length - 1]] : null;
        const boxW = span ? span[1] - span[0] : (fd.maxW ?? 80);
        const left = span
          ? span[0]
          : fd.align === 'right'
            ? fd.x - boxW
            : fd.align === 'center'
              ? fd.x - boxW / 2
              : fd.x;

        if (editing) {
          return (
            <input
              key={fd.key}
              data-key={fd.key}
              className={`${f.input} ${mark}`}
              style={{
                left: px(left - 1),
                top: py(fd.y - fd.size - 1.5),
                width: px(boxW + 2),
                height: py(fd.size + 4),
                fontSize: fs(Math.min(fd.size, 10)),
                textAlign: fd.align === 'right' ? 'right' : fd.align === 'left' ? 'left' : 'center',
                fontWeight: WEIGHT[fd.font],
                color: form.ink,
                letterSpacing: span ? fs((boxW / Math.max(1, (fd.cells?.length ?? 2) - 1)) * 0.35) : undefined,
              }}
              value={value}
              maxLength={120}
              aria-label={fd.label}
              title={fd.label}
              onChange={(e) => onChange(fd.key, e.target.value)}
            />
          );
        }
        if (!value) {
          return problems.has(fd.key) || focus === fd.key ? (
            <span
              key={fd.key}
              data-key={fd.key}
              className={`${f.hint} ${mark}`}
              style={{
                left: px(left),
                top: py(fd.y - fd.size),
                width: px(boxW),
                height: py(fd.size + 2),
              }}
            />
          ) : null;
        }
        if (span && fd.cells) {
          return (
            <span key={fd.key} data-key={fd.key} className={`${f.group} ${mark}`}>
              {value
                .slice(0, fd.cells.length - 1)
                .split('')
                .map((ch, i) =>
                  text(`${fd.key}-${i}`, ch, (fd.cells![i] + fd.cells![i + 1]) / 2, fd.y, fd.size, fd.font, 'center')
                )}
            </span>
          );
        }
        const size = fitted(fd, value);
        return (
          <span key={fd.key} data-key={fd.key} className={`${f.group} ${mark}`} title={fd.label}>
            {text(fd.key, value, fd.x, fd.y, size, fd.font, fd.align)}
          </span>
        );
      })}

      {page === 0 &&
        form.notes.page1.map((line, i) => text(`note-${i}`, line, 566, 773.5 + 7.5 * i, 6.5, 'i', 'right'))}
      {page > 0 && (
        <>
          {last &&
            [
              ['b20_value', 560, 268.5],
              ['b21_value', 560, 515.5],
              ['b22_gvalue', 293, 745.5],
              ['b22_svalue', 560, 745.5],
            ].map(([k, x, y]) =>
              text(`t-${k}`, amount(totals[k as string] ?? 0), x as number, y as number, 10, 'b', 'right')
            )}
          {form.pages > 2 && text('annex', `Annex sheet ${page} of ${form.pages - 1}`, 470, 48, 7.5, 'i', 'left')}
          {text('annex-note', form.notes.annex[0], 56, 786, 7, 'i', 'left')}
        </>
      )}
    </div>
  );
}
