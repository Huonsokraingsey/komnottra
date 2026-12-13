'use client';

import { useEffect, useState } from 'react';
import { BadgeCheck, CheckCircle2, Circle, Landmark, Loader2, RotateCcw } from 'lucide-react';
import c from './Camdx.module.css';
import { day, riel, stamp } from './format';
import type { VatFiled } from './types';

const STEP_MS = 900;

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

const reducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/**
 * A refund claim's journey at GDT, at the top of the VAT page: prepared, sent, the cross-check of
 * each receipt against the seller's own VAT return, then the decision. Right after the claim is sent
 * it plays step by step; afterwards it shows where things stand. All simulated: the CamDX sandbox
 * is read-only.
 */
export function RefundTracker({ filed, animate }: { filed: VatFiled; animate: boolean }) {
  const lines = filed.lines;
  // 0 prepared · 1 sent · 2..(2+n-1) each receipt checked · 2+n decision
  const last = 2 + lines.length;
  const [shown, setShown] = useState(() => (animate && !reducedMotion() ? 0 : last + 1));

  useEffect(() => {
    if (shown > last) return;
    const t = setTimeout(() => setShown((n) => n + 1), shown >= 2 && shown < last ? STEP_MS * 1.2 : STEP_MS);
    return () => clearTimeout(t);
  }, [shown, last]);

  const done = (i: number) => shown > i;
  const active = (i: number) => shown === i;
  const asked = filed.result?.refundAsked ?? filed.boxes['17'] ?? 0;
  // GDT refunds the credit asked for (box 17), as far as the matched receipts' VAT covers it.
  const accepted = Math.min(asked, filed.result?.accepted ?? 0);
  const matched = lines.filter((l) => l.result === 'accepted').length;
  const left = workingDaysUntil(filed.decisionDue);
  const held = filed.result?.held ?? [];
  const toFix = held.filter((h) => h.status !== 'no');
  const nothing = held.length - toFix.length;
  const finished = shown > last;

  const mark = (i: number) =>
    done(i) ? (
      <CheckCircle2 size={18} className={c.trackDone} aria-hidden />
    ) : active(i) ? (
      <Loader2 size={18} className={c.trackSpin} aria-hidden />
    ) : (
      <Circle size={18} className={c.trackWait} aria-hidden />
    );

  return (
    <section className={c.tracker} aria-label="Your refund claim" aria-live="polite">
      <div className={c.trackHead}>
        <div>
          <span className={c.nextLabel}>Your refund claim</span>
          <h2 className={c.trackTitle}>
            {finished
              ? accepted >= asked
                ? 'Refund approved'
                : accepted > 0
                  ? 'Refund partly approved'
                  : 'Refund refused'
              : 'Sending your claim to GDT…'}
            <span className={c.trackSim}>simulated</span>
          </h2>
        </div>
        {finished && (
          <button type="button" className={c.lineLink} onClick={() => setShown(0)}>
            <RotateCcw size={13} aria-hidden /> Replay
          </button>
        )}
      </div>

      <ol className={c.track}>
        <li className={done(0) ? c.trackStepDone : ''}>
          {mark(0)}
          <div>
            <b>Claim prepared</b>
            <span>
              {lines.length} receipt{lines.length === 1 ? '' : 's'} · {riel(asked)} of VAT asked back (box 17)
            </span>
          </div>
        </li>
        <li className={done(1) ? c.trackStepDone : ''}>
          {mark(1)}
          <div>
            <b>Sent to GDT</b>
            {shown >= 1 && (
              <span>
                {stamp(filed.filedAt)} · reference <code>{filed.reference}</code>
              </span>
            )}
          </div>
        </li>
        <li className={done(last - 1) ? c.trackStepDone : ''}>
          {lines.length === 0 || done(last - 1) ? (
            <CheckCircle2 size={18} className={done(1) ? c.trackDone : c.trackWait} aria-hidden />
          ) : shown >= 2 ? (
            <Loader2 size={18} className={c.trackSpin} aria-hidden />
          ) : (
            <Circle size={18} className={c.trackWait} aria-hidden />
          )}
          <div>
            <b>GDT cross-check</b>
            <span>
              {shown < 2
                ? "Each receipt is matched to the seller's own VAT return."
                : `${Math.min(Math.max(shown - 2, 0), lines.length)} of ${lines.length} checked · ${done(last - 1) ? matched : lines.slice(0, Math.max(shown - 2, 0)).filter((l) => l.result === 'accepted').length} matched`}
            </span>
            {shown >= 2 && (
              <ul className={c.trackLines}>
                {lines.map((l, i) => {
                  const at = 2 + i;
                  if (shown < at) return null;
                  return (
                    <li key={l.receiptId}>
                      {done(at) ? (
                        <CheckCircle2 size={14} className={c.trackDone} aria-hidden />
                      ) : (
                        <Loader2 size={14} className={c.trackSpin} aria-hidden />
                      )}
                      <span>
                        <b>{l.ref}</b> {l.supplier} · {riel(l.vat)}
                        <em>
                          {done(at)
                            ? l.resultMessage || 'Matched to the seller’s VAT return.'
                            : 'Checking with the seller’s VAT return…'}
                        </em>
                      </span>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </li>
        <li className={finished ? c.trackStepDone : ''}>
          {mark(last)}
          <div>
            <b>GDT decision</b>
            <span>
              {finished ? 'Decided (simulated).' : shown === last ? 'GDT is deciding…' : 'After the cross-check.'}
            </span>
          </div>
        </li>
      </ol>

      {finished && (
        <div className={`${c.decision} ${accepted >= asked ? '' : c.decisionPart}`}>
          <BadgeCheck size={28} aria-hidden />
          <div>
            <b>
              {riel(accepted)} <small>of {riel(asked)} approved</small>
            </b>
            <span>
              Every receipt in the claim matched the seller&apos;s own VAT return, so GDT approves the refund. It is
              paid to the company&apos;s bank account registered with GDT.
            </span>
            <span className={c.decisionNote}>
              <Landmark size={12} aria-hidden /> In real life GDT decides within 40 working days: by{' '}
              {day(filed.decisionDue)}
              {left !== null ? ` (${left} working day${left === 1 ? '' : 's'} left)` : ''}. Here the decision is
              simulated: the CamDX sandbox is read-only.
            </span>
          </div>
        </div>
      )}

      {finished && held.length > 0 && (
        <p className={c.stepNote}>
          {toFix.length > 0 &&
            `${toFix.length} receipt${toFix.length === 1 ? '' : 's'} that need${toFix.length === 1 ? 's' : ''} fixing (${riel(
              toFix.reduce((a, h) => a + h.vat, 0)
            )} VAT) stayed out: fix and claim ${toFix.length === 1 ? 'it' : 'them'} in a later month. `}
          {nothing > 0 &&
            `${nothing} receipt${nothing === 1 ? '' : 's'} with no VAT ${nothing === 1 ? 'was' : 'were'} not part of the claim.`}
        </p>
      )}
    </section>
  );
}
