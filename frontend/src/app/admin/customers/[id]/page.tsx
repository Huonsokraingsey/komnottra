'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Lock } from 'lucide-react';
import { useConfirm } from '@/context/ConfirmContext';
import { useUI } from '@/context/UIContext';
import {
  useAdminCustomer, useEditDeal, useEndPlan, usePaymentPreview, useRecordPayment, type PaymentInput,
} from '@/hooks/useAdmin';
import {
  LoadError, Loading, PaymentStatus, PlanTag, RefundButton, ResendEmailButton, ReviewItem, StatusTag, day, limit, money,
  parseCents, when,
} from '@/components/admin/parts';
import type { AdminCustomerDetail, AdminDeal, AdminPayment, PlanKey } from '@/types';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/admin.module.css';

const PAID_PLANS: PlanKey[] = ['SMART', 'GROWTH', 'ENTERPRISE'];
const PLAN_NAME: Record<PlanKey, string> = { FREE: 'Free', SMART: 'Smart', GROWTH: 'Growth', ENTERPRISE: 'Enterprise' };

type Panel = null | 'start' | 'upgrade' | 'deal' | 'end' | 'pay' | 'gift' | 'nextDeal';

export default function AdminCustomerPage() {
  const { id } = useParams<{ id: string }>();
  const { data, error, isPending } = useAdminCustomer(id);

  if (isPending) return <Loading />;
  if (!data) return <LoadError error={error} />;
  const c = data.customer;

  return (
    <div className={styles.page}>
      <Link href="/admin/customers" className={styles.back}>
        <ArrowLeft size={15} aria-hidden /> All customers
      </Link>

      <div className={styles.custHeader}>
        <div>
          <h1 className={styles.title}>{c.name}</h1>
          <p className={styles.subtitle}>{c.email} · signed up {when(c.signedUpAt).split(',')[0]}</p>
        </div>
        <div className={styles.custHeaderTags}>
          <PlanTag plan={c.plan} name={c.planName} /> <StatusTag status={c.status} />
        </div>
      </div>

      <div className={styles.monthCards}>
        <ThisMonthCard data={data} />
        {data.nextMonth && <NextMonthCard data={data} />}
      </div>

      <section className={styles.card} aria-labelledby="payments-title">
        <h2 id="payments-title" className={styles.cardTitle}>Payments</h2>
        {data.payments.length === 0 ? (
          <div className={styles.muted}>No payments yet.</div>
        ) : (
          <ul className={styles.list}>
            {data.payments.map((p) => (
              <li key={p.id} className={styles.listRow}>
                <div className={styles.listMain}>
                  <div className={`${styles.listTitle} ${p.status === 'REFUNDED' ? styles.refunded : ''}`}>
                    {p.gift ? 'Free month' : money(p.amountCents)} · {p.planName} ({kindWord(p.kind)}) · <code>{p.reference}</code>
                  </div>
                  <div className={styles.rowMeta}>
                    {day(p.coversFrom)} – {day(p.coversTo)} · {p.online ? `online (${p.provider})` : 'recorded by hand'} ·{' '}
                    {when(p.paidAt)}
                    {p.providerRef && <> · ref <code>{p.providerRef}</code></>}
                    {p.note && <> · {p.note}</>}
                  </div>
                  {p.status === 'REFUNDED' && (
                    <div className={styles.refundLine}>
                      Refunded by {p.refundedBy === 'terminal' ? 'the terminal' : p.refundedBy}, {when(p.refundedAt)}: “{p.refundNote}”
                    </div>
                  )}
                </div>
                <div className={styles.listSide}>
                  <PaymentStatus payment={p} />
                  <ResendEmailButton payment={p} />
                  <RefundButton payment={p} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {data.checkouts.length > 0 && (
        <section className={styles.card} aria-labelledby="checkouts-title">
          <h2 id="checkouts-title" className={styles.cardTitle}>Online payment attempts</h2>
          <p className={styles.cardHint}>Each time they pressed Pay (latest 20). Paid ones also appear above.</p>
          <ul className={styles.list}>
            {data.checkouts.map((co) =>
              co.status === 'NEEDS_REVIEW' || co.status === 'RESOLVED' ? (
                <li key={co.id}>
                  <ReviewItem checkout={co} showCustomer={false} />
                </li>
              ) : (
                <li key={co.id} className={styles.listRow}>
                  <div className={styles.listMain}>
                    <div className={styles.listTitle}>
                      {money(co.amountCents)} · {co.planName} ({kindWord(co.kind)})
                    </div>
                    <div className={styles.rowMeta}>{when(co.createdAt)}</div>
                  </div>
                  <span className={`${styles.tag} ${co.status === 'PAID' ? styles.tagGreen : styles.tagMuted}`}>
                    {co.status === 'PENDING' ? 'Waiting' : co.status.charAt(0) + co.status.slice(1).toLowerCase()}
                  </span>
                </li>
              )
            )}
          </ul>
        </section>
      )}

      <section className={styles.card} aria-labelledby="log-title">
        <h2 id="log-title" className={styles.cardTitle}>Activity</h2>
        <p className={styles.cardHint}>Changes made by hand to this account, newest first.</p>
        {data.actions.length === 0 ? (
          <div className={styles.muted}>Nothing changed by hand yet.</div>
        ) : (
          <ul className={styles.list}>
            {data.actions.map((a) => (
              <li key={a.id} className={styles.logRow}>
                <div className={styles.listTitle}>{a.summary}</div>
                <div className={styles.rowMeta}>
                  {a.admin === 'terminal' ? 'from the terminal' : a.admin} · {when(a.createdAt)}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function kindWord(kind: string): string {
  return kind === 'NEW' ? 'started' : kind === 'UPGRADE' ? 'upgrade' : kind === 'RENEWAL' ? 'next month' : kind.toLowerCase();
}

function ordinal(n: number): string {
  const suffix = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ({ 1: 'st', 2: 'nd', 3: 'rd' } as Record<number, string>)[n % 10] || 'th';
  return `${n}${suffix}`;
}

function dealText(d: AdminDeal): string {
  const price = d.priceCents !== null ? ` · ${money(d.priceCents)} a month` : '';
  return `${(d.receipts ?? 0).toLocaleString('en-US')} receipts each month · ${d.workspaces} workspace${d.workspaces === 1 ? '' : 's'}${price}`;
}

function PaidLines({ payments }: { payments: AdminPayment[] }) {
  return (
    <ul className={styles.paidLines}>
      {payments.map((p) => (
        <li key={p.id}>
          {p.gift ? <b>Free month</b> : <>Paid <b>{money(p.amountCents)}</b></>} ({kindWord(p.kind)}) · <code>{p.reference}</code> ·{' '}
          {p.online ? 'online' : 'by hand'}, {when(p.paidAt).split(',')[0]}
          {p.status === 'REFUNDED' && <b className={styles.refundedMark}> · refunded</b>}
        </li>
      ))}
    </ul>
  );
}

// ---------------------------------------------------------------------------
// This month
// ---------------------------------------------------------------------------

function ThisMonthCard({ data }: { data: AdminCustomerDetail }) {
  const t = data.thisMonth;
  const c = data.customer;
  const [panel, setPanel] = useState<Panel>(null);
  const free = t.plan === 'FREE';
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));
  const usedPct = t.receiptLimit ? Math.min(100, Math.round((t.receiptsUsed / t.receiptLimit) * 100)) : 0;

  return (
    <section className={styles.monthCard} aria-labelledby="this-month-title">
      <div className={styles.monthHead}>
        <h2 id="this-month-title" className={styles.monthTitle}>
          This month <span className={styles.monthDates}>{day(t.from)} – {day(t.to)}</span>
        </h2>
        <PlanTag plan={t.plan} name={t.planName} />
      </div>

      {free ? (
        <p className={styles.monthText}>
          On Free{c.status === 'ended' && c.endedPlan ? ` since ${day(c.endedOn)} (their ${PLAN_NAME[c.endedPlan]} plan wasn’t renewed)` : ''}.
        </p>
      ) : (
        <>
          {t.payments.length > 0 && <PaidLines payments={t.payments} />}
          {t.deal && <p className={styles.monthText}>Deal: {dealText(t.deal)}</p>}
          <p className={styles.monthMuted}>Billing date: the {ordinal(t.billingDay)} of each month.</p>
        </>
      )}

      <div className={styles.usage}>
        <div className={styles.usageTop}>
          <span>Receipts used</span>
          <b>{t.receiptsUsed.toLocaleString('en-US')} / {limit(t.receiptLimit)}</b>
        </div>
        {t.receiptLimit !== null && (
          <div className={styles.usageTrack} role="progressbar" aria-valuenow={usedPct} aria-valuemin={0} aria-valuemax={100} aria-label="Receipts used">
            <div className={`${styles.usageFill} ${usedPct >= 90 ? styles.usageFillHigh : ''}`} style={{ width: `${usedPct}%` }} />
          </div>
        )}
      </div>
      <div className={styles.usageNote}>
        {c.workspaces} of {limit(t.workspaceLimit)} workspace{t.workspaceLimit === 1 ? '' : 's'} ·{' '}
        {t.userLimit === null ? 'unlimited people' : `up to ${t.userLimit} ${t.userLimit === 1 ? 'person' : 'people'}`} per workspace
      </div>
      {data.workspaces.length > 0 && (
        <ul className={styles.wsList}>
          {data.workspaces.map((w) => (
            <li key={w.id} className={styles.wsItem}>
              <span className={styles.wsName}>
                {w.locked && <Lock size={13} aria-label="Locked" />} {w.name}
              </span>
              <span className={styles.wsMeta}>
                {w.members} member{w.members === 1 ? '' : 's'}
                {w.pendingInvites > 0 && ` + ${w.pendingInvites} invited`} · {w.receiptsThisPeriod} receipts
                {w.locked && ' · locked'}
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className={styles.monthButtons}>
        {free && (
          <button type="button" className={ds.btnPrimary} aria-expanded={panel === 'start'} onClick={() => toggle('start')}>
            Start a plan
          </button>
        )}
        {!free && t.upgradeTo.length > 0 && (
          <button type="button" className={ds.btnSecondary} aria-expanded={panel === 'upgrade'} onClick={() => toggle('upgrade')}>
            Upgrade
          </button>
        )}
        {t.plan === 'ENTERPRISE' && t.deal && (
          <button type="button" className={ds.btnSecondary} aria-expanded={panel === 'deal'} onClick={() => toggle('deal')}>
            Edit deal
          </button>
        )}
        {!free && (
          <button type="button" className={`${ds.btnSecondary} ${styles.btnDangerText}`} aria-expanded={panel === 'end'} onClick={() => toggle('end')}>
            End plan now…
          </button>
        )}
      </div>

      {(panel === 'start' || panel === 'upgrade') && (
        <PayForm data={data} when="now" plans={t.upgradeTo} gift={false} onDone={() => setPanel(null)} />
      )}
      {panel === 'deal' && t.deal && <DealForm data={data} which="this" deal={t.deal} onDone={() => setPanel(null)} />}
      {panel === 'end' && <EndPlanForm data={data} onDone={() => setPanel(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Next month
// ---------------------------------------------------------------------------

function NextMonthCard({ data }: { data: AdminCustomerDetail }) {
  const n = data.nextMonth!;
  const [panel, setPanel] = useState<Panel>(null);
  const toggle = (p: Panel) => setPanel((cur) => (cur === p ? null : p));

  return (
    <section className={styles.monthCard} aria-labelledby="next-month-title">
      <div className={styles.monthHead}>
        <h2 id="next-month-title" className={styles.monthTitle}>
          Next month <span className={styles.monthDates}>{day(n.from)} – {day(n.to)}</span>
        </h2>
        {n.paid && n.plan ? (
          <PlanTag plan={n.plan} name={n.planName ?? n.plan} />
        ) : (
          <span className={`${styles.tag} ${styles.tagAmber}`}>Not paid yet</span>
        )}
      </div>

      {n.paid ? (
        <>
          <PaidLines payments={n.payments} />
          {n.deal && <p className={styles.monthText}>Deal from {day(n.from, false)}: {dealText(n.deal)}</p>}
          {n.plan && n.plan !== data.thisMonth.plan && (
            <p className={styles.monthMuted}>They switch from {data.thisMonth.planName} to {n.planName} on {day(n.from, false)}.</p>
          )}
        </>
      ) : (
        <p className={styles.monthText}>Due by {day(n.from)}, or they go to Free that day.</p>
      )}

      <div className={styles.monthButtons}>
        {!n.paid && (
          <>
            <button type="button" className={ds.btnPrimary} aria-expanded={panel === 'pay'} onClick={() => toggle('pay')}>
              Record payment
            </button>
            <button type="button" className={ds.btnSecondary} aria-expanded={panel === 'gift'} onClick={() => toggle('gift')}>
              Free month
            </button>
          </>
        )}
        {n.paid && n.deal && (
          <button type="button" className={ds.btnSecondary} aria-expanded={panel === 'nextDeal'} onClick={() => toggle('nextDeal')}>
            Edit deal
          </button>
        )}
      </div>

      {(panel === 'pay' || panel === 'gift') && (
        <PayForm key={panel} data={data} when="next" plans={PAID_PLANS} gift={panel === 'gift'} onDone={() => setPanel(null)} />
      )}
      {panel === 'nextDeal' && n.deal && <DealForm data={data} which="next" deal={n.deal} onDone={() => setPanel(null)} />}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Forms
// ---------------------------------------------------------------------------

function wholeNumber(text: string): number | null | undefined {
  const t = text.replace(/[,\s]/g, '');
  if (!t) return null;
  return /^\d{1,7}$/.test(t) ? Number(t) : undefined;
}

/** Record a payment or a free month: starting a plan or upgrading (now), or next month. */
function PayForm({
  data, when: timing, plans, gift: initialGift, onDone,
}: { data: AdminCustomerDetail; when: 'now' | 'next'; plans: PlanKey[]; gift: boolean; onDone: () => void }) {
  const c = data.customer;
  const current = data.thisMonth;
  const [gift, setGift] = useState(initialGift);
  const [plan, setPlan] = useState<PlanKey>(timing === 'next' && plans.includes(current.plan) ? current.plan : plans[0]);
  const prefill = current.plan === 'ENTERPRISE' ? current.deal : null; // renewing: the deal as it is
  const [price, setPrice] = useState(prefill?.priceCents ? (prefill.priceCents / 100).toString() : '');
  const [receipts, setReceipts] = useState(prefill?.receipts?.toString() ?? '');
  const [workspaces, setWorkspaces] = useState(prefill?.workspaces?.toString() ?? '');
  const [reference, setReference] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const record = useRecordPayment(c.id);
  const confirm = useConfirm();
  const { setSettingsNotice } = useUI();

  const enterprise = plan === 'ENTERPRISE';
  const priceCents = enterprise && !gift ? parseCents(price) : null;
  const validPrice = priceCents === null || !Number.isNaN(priceCents) ? priceCents : null;

  // Re-check what it would do a moment after typing stops.
  const [asked, setAsked] = useState({ plan, when: timing, gift, priceCents: validPrice });
  useEffect(() => {
    const t = setTimeout(() => setAsked({ plan, when: timing, gift, priceCents: validPrice }), 300);
    return () => clearTimeout(t);
  }, [plan, timing, gift, validPrice]);
  const { data: check, isFetching } = usePaymentPreview(c.id, asked);
  // Only trust the sentence once it's about exactly what the form says now.
  const fresh =
    !isFetching && asked.plan === plan && asked.gift === gift && asked.when === timing && asked.priceCents === validPrice;
  const preview = check?.preview ?? null;
  const problem = check?.problem ?? '';

  const r = enterprise ? wholeNumber(receipts) : null;
  const w = enterprise ? wholeNumber(workspaces) : null;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (problem || !preview || !fresh) return;
    if (enterprise) {
      if (!gift && (priceCents === null || Number.isNaN(priceCents) || priceCents <= 0))
        return setError('Write the monthly price agreed, e.g. 250.');
      if (!r || !w) return setError('Write the deal: receipts each month and workspaces (whole numbers, at least 1).');
    }
    const amount = gift ? 0 : preview.amountCents;
    const ok = await confirm({
      title: gift
        ? `Give ${c.name} ${PLAN_NAME[plan]} for free?`
        : `Record ${money(amount)} for ${PLAN_NAME[plan]}?`,
      message: (
        <>
          {preview.headline}
          {enterprise && r && w && <><br />Deal: {r.toLocaleString('en-US')} receipts each month, {w} workspaces.</>}
          <br />
          {gift ? 'No email is sent, and it isn’t counted as money received.' : `${c.email} gets the “Payment received” email.`}
        </>
      ),
      confirmLabel: gift ? 'Give free month' : 'Record payment',
    });
    if (!ok) return;
    const input: PaymentInput = {
      plan, when: timing, gift, priceCents: enterprise && !gift ? priceCents : null,
      receipts: enterprise ? r ?? null : null, workspaces: enterprise ? w ?? null : null,
      reference: gift ? '' : reference.trim(), note: note.trim(),
    };
    record.mutate(input, {
      onSuccess: (res) => {
        const ref = (res as { payment?: { reference?: string } }).payment?.reference;
        setSettingsNotice(gift ? `Free month of ${PLAN_NAME[plan]} given to ${c.name}.` : `Payment recorded${ref ? ` (${ref})` : ''}.`);
        onDone();
      },
      onError: (err) => setError(err.message),
    });
  };

  const amountLine = gift
    ? 'Free month: no email, and it isn’t counted as money received.'
    : preview?.amountCents === null || preview?.amountCents === undefined
      ? 'Write the monthly price to see the amount.'
      : `Amount to record: ${money(preview.amountCents)}. ${c.email} gets the “Payment received” email.`;

  return (
    <form className={styles.panel} onSubmit={submit}>
      <div className={styles.choice} role="radiogroup" aria-label="Payment or free month">
        <label className={`${styles.choiceItem} ${!gift ? styles.choiceOn : ''}`}>
          <input type="radio" name="gift" checked={!gift} onChange={() => setGift(false)} /> Payment received
        </label>
        <label className={`${styles.choiceItem} ${gift ? styles.choiceOn : ''}`}>
          <input type="radio" name="gift" checked={gift} onChange={() => setGift(true)} /> Free month (gift)
        </label>
      </div>

      <label className={ds.formLabel} htmlFor="pay-plan">Plan</label>
      <select id="pay-plan" className={ds.formInput} value={plan} onChange={(e) => { setPlan(e.target.value as PlanKey); setError(''); }}>
        {plans.map((p) => (
          <option key={p} value={p}>{PLAN_NAME[p]}{p === 'SMART' ? ' ($20 a month)' : p === 'GROWTH' ? ' ($30 a month)' : ' (price agreed per customer)'}</option>
        ))}
      </select>

      {enterprise && (
        <div className={styles.dealFields}>
          {!gift && (
            <div>
              <label className={ds.formLabel} htmlFor="deal-price">Monthly price (USD)</label>
              <input id="deal-price" className={ds.formInput} inputMode="decimal" placeholder="e.g. 250" value={price} onChange={(e) => { setPrice(e.target.value); setError(''); }} />
            </div>
          )}
          <div>
            <label className={ds.formLabel} htmlFor="deal-receipts">Receipts each month</label>
            <input id="deal-receipts" className={ds.formInput} inputMode="numeric" placeholder="e.g. 2000" value={receipts} onChange={(e) => { setReceipts(e.target.value); setError(''); }} />
          </div>
          <div>
            <label className={ds.formLabel} htmlFor="deal-workspaces">Workspaces</label>
            <input id="deal-workspaces" className={ds.formInput} inputMode="numeric" placeholder="e.g. 10" value={workspaces} onChange={(e) => { setWorkspaces(e.target.value); setError(''); }} />
          </div>
        </div>
      )}

      <div className={`${styles.preview} ${problem ? styles.previewProblem : ''} ${fresh ? '' : styles.previewStale}`} aria-live="polite" aria-busy={!fresh}>
        {problem ? (
          problem
        ) : preview ? (
          <>
            <b>{preview.headline}</b>
            {preview.breakdown.map((line) => <div key={line} className={styles.previewLine}>{line}</div>)}
            {enterprise && r && w && (
              <div className={styles.previewLine}>
                Deal {timing === 'next' ? `from ${day(preview.coversFrom, false)}` : 'from today'}: {r.toLocaleString('en-US')} receipts each
                month, {w} workspaces.{timing === 'next' && current.deal ? ' This month keeps its own deal.' : ''}
              </div>
            )}
            <div className={styles.previewLine}>{amountLine}</div>
          </>
        ) : (
          'Working it out…'
        )}
      </div>

      {!gift && (
        <>
          <label className={ds.formLabel} htmlFor="pay-ref">Reference (optional)</label>
          <input id="pay-ref" className={ds.formInput} maxLength={100} placeholder="e.g. the bank transfer’s reference" value={reference} onChange={(e) => setReference(e.target.value)} />
        </>
      )}
      <label className={ds.formLabel} htmlFor="pay-note">Note (optional)</label>
      <input id="pay-note" className={ds.formInput} maxLength={300} placeholder={gift ? 'e.g. Thank-you month for early users' : 'e.g. Paid cash at the office'} value={note} onChange={(e) => setNote(e.target.value)} />

      {error && <div className={ds.fieldError} role="alert">{error}</div>}
      <div className={styles.panelActions}>
        <button type="button" className={ds.btnSecondary} onClick={onDone}>Cancel</button>
        <button type="submit" className={ds.btnPrimary} disabled={!!problem || !preview || !fresh || record.isPending}>
          {record.isPending ? 'Saving…' : gift ? 'Give free month…' : 'Record payment…'}
        </button>
      </div>
    </form>
  );
}

/** An Enterprise deal's numbers. The price stays: it's what was agreed and paid. */
function DealForm({ data, which, deal, onDone }: { data: AdminCustomerDetail; which: 'this' | 'next'; deal: AdminDeal; onDone: () => void }) {
  const c = data.customer;
  const [receipts, setReceipts] = useState(deal.receipts?.toString() ?? '');
  const [workspaces, setWorkspaces] = useState(deal.workspaces?.toString() ?? '');
  const [error, setError] = useState('');
  const save = useEditDeal(c.id);
  const confirm = useConfirm();
  const { setSettingsNotice } = useUI();

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const r = wholeNumber(receipts);
    const w = wholeNumber(workspaces);
    if (!r || !w) return setError('Use whole numbers, at least 1.');
    const fewer = which === 'this' && w < c.workspaces;
    const ok = await confirm({
      title: which === 'this' ? 'Change this month’s deal now?' : 'Change next month’s deal?',
      message: (
        <>
          {r.toLocaleString('en-US')} receipts each month, {w} workspaces.{' '}
          {which === 'this'
            ? 'It applies right away. Next month, if already paid, keeps its own deal.'
            : `It starts on ${day(data.nextMonth?.from, false)}.`}
          {fewer && <><br />They have {c.workspaces} workspaces, so the newest ones lock (nothing is deleted).</>}
        </>
      ),
      confirmLabel: 'Save deal',
      tone: fewer ? 'danger' : 'primary',
    });
    if (!ok) return;
    save.mutate(
      { which, receipts: r, workspaces: w },
      {
        onSuccess: (res) => {
          setSettingsNotice((res as { changed?: boolean }).changed ? 'Deal saved.' : 'Nothing changed.');
          onDone();
        },
        onError: (err) => setError(err.message),
      }
    );
  };

  return (
    <form className={styles.panel} onSubmit={submit}>
      <p className={styles.panelHint}>
        {which === 'this' ? 'Changes this month, right away.' : 'Changes next month’s deal.'} The price stays{' '}
        {deal.priceCents !== null ? `(${money(deal.priceCents)} a month)` : ''}: it’s what was agreed and paid.
      </p>
      <div className={styles.dealFields}>
        <div>
          <label className={ds.formLabel} htmlFor={`${which}-receipts`}>Receipts each month</label>
          <input id={`${which}-receipts`} className={ds.formInput} inputMode="numeric" value={receipts} onChange={(e) => { setReceipts(e.target.value); setError(''); }} />
        </div>
        <div>
          <label className={ds.formLabel} htmlFor={`${which}-workspaces`}>Workspaces</label>
          <input id={`${which}-workspaces`} className={ds.formInput} inputMode="numeric" value={workspaces} onChange={(e) => { setWorkspaces(e.target.value); setError(''); }} />
        </div>
      </div>
      {error && <div className={ds.fieldError} role="alert">{error}</div>}
      <div className={styles.panelActions}>
        <button type="button" className={ds.btnSecondary} onClick={onDone}>Cancel</button>
        <button type="submit" className={ds.btnPrimary} disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save deal…'}</button>
      </div>
    </form>
  );
}

/** To Free today, with a reason. Refunds happen outside the app. */
function EndPlanForm({ data, onDone }: { data: AdminCustomerDetail; onDone: () => void }) {
  const c = data.customer;
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const end = useEndPlan(c.id);
  const confirm = useConfirm();
  const { setSettingsNotice } = useUI();
  const nextPaid = !!data.nextMonth?.paid;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (reason.trim().length < 3) return setError('Write why, e.g. “refunded $20 via ABA, customer asked to stop”.');
    const ok = await confirm({
      title: `End ${c.name}’s ${data.thisMonth.planName} plan now?`,
      message: (
        <>
          They’re on Free from now: 30 receipts a month and 1 workspace (extra ones lock; nothing is deleted).
          {nextPaid && ' Next month, already paid, is cancelled too.'} No money is sent back by this: refund them yourself.
        </>
      ),
      confirmLabel: 'End plan',
      tone: 'danger',
    });
    if (!ok) return;
    end.mutate(reason.trim(), {
      onSuccess: (res) => {
        setSettingsNotice((res as { message?: string }).message || 'Plan ended.');
        onDone();
      },
      onError: (err) => setError(err.message),
    });
  };

  return (
    <form className={`${styles.panel} ${styles.panelDanger}`} onSubmit={submit}>
      <p className={styles.panelHint}>
        Moves them to Free today. For refunds, cancellations or misuse: refund them outside the app first (CutLuy or
        bank), then end it here. {nextPaid && 'Their paid next month is cancelled too.'} Then mark the money you sent
        back with “Mark as refunded” under Payments, so it stops counting as received.
      </p>
      <label className={ds.formLabel} htmlFor="end-reason">Reason</label>
      <input id="end-reason" className={ds.formInput} maxLength={500} placeholder="e.g. Refunded $20 via ABA, customer asked to stop" value={reason} onChange={(e) => { setReason(e.target.value); setError(''); }} />
      {error && <div className={ds.fieldError} role="alert">{error}</div>}
      <div className={styles.panelActions}>
        <button type="button" className={ds.btnSecondary} onClick={onDone}>Cancel</button>
        <button type="submit" className={ds.btnDanger} disabled={end.isPending}>{end.isPending ? 'Ending…' : 'End plan…'}</button>
      </div>
    </form>
  );
}
