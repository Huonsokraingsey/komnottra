'use client';

import { useState } from 'react';
import { Check, Copy, KeyRound, Landmark, Loader2, Send } from 'lucide-react';
import { useConfirm } from '@/context/ConfirmContext';
import { useCreateGrant, usePassport, useRevokeGrant } from '@/hooks/useCamdxData';
import styles from '@/styles/dashboard.module.css';
import c from './Camdx.module.css';
import { day, month, Problem, riel, stamp } from './format';
import type { Grant, Passport, PassportSection } from './types';

const SECTION_LABELS: Record<PassportSection, string> = {
  identity: 'Registration',
  compliance: 'Patent & licences',
  sales: 'Sales declared to GDT',
  purchases: 'Purchases (e-invoices)',
  books: 'Approved books',
};

function Months<T extends { month: string }>({ rows, value, label, alt }: {
  rows: T[];
  value: (r: T) => number;
  label: (r: T) => string;
  alt?: boolean;
}) {
  const max = Math.max(1, ...rows.map(value));
  if (rows.length === 0) return <p className={c.panelNote}>Nothing on record yet.</p>;
  return (
    <div>
      {rows.map((r) => (
        <div key={r.month} className={c.monthRow}>
          <span>{month(r.month)}</span>
          <span className={`${c.monthBar} ${alt ? c.monthBarAlt : ''}`} style={{ width: `${(value(r) / max) * 100}%` }} />
          <span className={c.monthValue}>{label(r)}</span>
        </div>
      ))}
    </div>
  );
}

/** The passport as a lender sees it, section by section, each with its source. */
function PassportView({ p }: { p: Passport }) {
  return (
    <div className={c.panel}>
      <div className={c.panelHead}>
        <div>
          <span className={c.source}>
            <Landmark size={12} aria-hidden /> Credit passport · as of {day(p.asOf)}
          </span>
          <p className={c.passportName} style={{ marginTop: 8 }}>
            {p.company.name}
          </p>
          <p className={c.panelNote}>TIN {p.company.tin} · what a lender sees with every section shared</p>
        </div>
      </div>

      <ul className={c.signals}>
        {p.signals.map((s) => (
          <li key={s.text}>
            <span className={`${c.dot} ${s.level === 'ok' ? c.dotOk : s.level === 'warning' ? c.dotWarning : ''}`} />
            {s.text}
          </li>
        ))}
      </ul>

      {p.identity && (
        <div className={c.section}>
          <div className={c.sectionHead}>
            <h3 className={c.sectionTitle}>{SECTION_LABELS.identity}</h3>
            <span className={c.sectionSource}>{p.identity.source}</span>
          </div>
          <dl className={c.facts}>
            <div>
              <dt>Tax registration</dt>
              <dd>{p.identity.taxStatus.toLowerCase()}</dd>
            </div>
            <div>
              <dt>Business status</dt>
              <dd>{p.identity.businessStatus.toLowerCase()}</dd>
            </div>
            <div>
              <dt>Area</dt>
              <dd>{p.identity.area || '—'}</dd>
            </div>
          </dl>
        </div>
      )}

      {p.compliance && (
        <div className={c.section}>
          <div className={c.sectionHead}>
            <h3 className={c.sectionTitle}>{SECTION_LABELS.compliance}</h3>
            <span className={c.sectionSource}>{p.compliance.source}</span>
          </div>
          <dl className={c.facts}>
            <div>
              <dt>Business patent {p.compliance.patent.year ?? ''}</dt>
              <dd>
                {p.compliance.patent.status.toLowerCase()}
                {p.compliance.patent.validUntil ? ` until ${day(p.compliance.patent.validUntil)}` : ''}
                {p.compliance.patent.daysLeft !== null && p.compliance.patent.daysLeft <= 30 && (
                  <span className={`${c.chip} ${c.chipWarn}`} style={{ marginLeft: 6 }}>
                    renew in {p.compliance.patent.daysLeft} days
                  </span>
                )}
              </dd>
            </div>
            {p.compliance.licences.map((l) => (
              <div key={`${l.issuer}-${l.number}`}>
                <dt>
                  {l.type.toLowerCase()} licence {l.number}
                </dt>
                <dd>
                  {l.status.toLowerCase()}
                  {l.expires ? ` until ${day(l.expires)}` : ''} · {l.issuer}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {p.sales && (
        <div className={c.section}>
          <div className={c.sectionHead}>
            <h3 className={c.sectionTitle}>{SECTION_LABELS.sales}</h3>
            <span className={c.sectionSource}>{p.sales.source}</span>
          </div>
          <Months
            rows={p.sales.months}
            value={(r) => r.total}
            label={(r) => `${riel(r.total)} · ${r.invoices} inv.`}
          />
        </div>
      )}

      {p.purchases && (
        <div className={c.section}>
          <div className={c.sectionHead}>
            <h3 className={c.sectionTitle}>{SECTION_LABELS.purchases}</h3>
            <span className={c.sectionSource}>{p.purchases.source}</span>
          </div>
          <Months
            alt
            rows={p.purchases.months}
            value={(r) => r.total}
            label={(r) => `${riel(r.total)} · ${r.invoices} inv.`}
          />
        </div>
      )}

      {p.books && (
        <div className={c.section}>
          <div className={c.sectionHead}>
            <h3 className={c.sectionTitle}>{SECTION_LABELS.books}</h3>
            <span className={c.sectionSource}>{p.books.source}</span>
          </div>
          {p.books.verifiedShare !== null && (
            <p className={c.panelNote} style={{ margin: 0 }}>
              {Math.round(p.books.verifiedShare * 100)}% of approved spending is with suppliers GDT has verified.
            </p>
          )}
          <Months
            alt
            rows={p.books.months}
            value={(r) => r.spending + r.income}
            label={(r) =>
              p.books!.currency === 'USD'
                ? `out $${Math.round(r.spending).toLocaleString('en-US')} · in $${Math.round(r.income).toLocaleString('en-US')}`
                : `out ${riel(r.spending)} · in ${riel(r.income)}`
            }
          />
        </div>
      )}

      <p className={c.panelNote} style={{ margin: 0 }}>
        Never shared: receipt photos, line items, staff names, who you buy from.
      </p>
    </div>
  );
}

function GrantForm({ sections, canEdit }: { sections: PassportSection[]; canEdit: boolean }) {
  const create = useCreateGrant();
  const [name, setName] = useState('ACLEDA Bank');
  const [member, setMember] = useState('BANK-ACLEDA');
  const [purpose, setPurpose] = useState('Working capital loan application');
  const [scope, setScope] = useState<PassportSection[]>(['identity', 'compliance', 'sales', 'books']);
  const [days, setDays] = useState(30);
  const [secret, setSecret] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    create.mutate(
      { consumerId: member, consumerName: name, purpose, scope, days },
      {
        onSuccess: (res) => {
          setSecret(res.secret);
          setCopied(false);
        },
        onError: (err) => setError((err as Error).message),
      }
    );
  };

  const copy = async () => {
    if (!secret) return;
    try {
      await navigator.clipboard.writeText(secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <div className={c.panel}>
      <div>
        <h3 className={c.panelTitle}>Share with a lender</h3>
        <p className={c.panelNote}>
          The lender reads your passport through CamDX, only the sections you tick, until the grant ends or you revoke it.
        </p>
      </div>
      {secret ? (
        <div className={c.secret} role="status">
          <b>
            <KeyRound size={14} aria-hidden style={{ verticalAlign: -2 }} /> Grant made. Give this key to {name}&apos;s CamDX team.
          </b>
          <div className={c.secretValue}>
            <code>{secret}</code>
            <button type="button" className={styles.btnSecondary} onClick={copy}>
              {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <span>It&apos;s shown only now: Komnottra keeps a fingerprint of it, not the key.</span>
          <button type="button" className={styles.btnSecondary} onClick={() => setSecret(null)} style={{ alignSelf: 'flex-start' }}>
            Done
          </button>
        </div>
      ) : (
        <form className={c.form} onSubmit={submit}>
          <div className={c.twoCols}>
            <label className={c.field}>
              Lender
              <input className={c.input} id="grant-name" value={name} onChange={(e) => setName(e.target.value)} required maxLength={120} disabled={!canEdit} />
            </label>
            <label className={c.field}>
              Its CamDX member id
              <input className={c.input} id="grant-member" value={member} onChange={(e) => setMember(e.target.value)} required maxLength={64} disabled={!canEdit} />
            </label>
          </div>
          <label className={c.field}>
            Purpose
            <input className={c.input} id="grant-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)} maxLength={200} disabled={!canEdit} />
          </label>
          <div className={c.field}>
            Sections to share
            <div className={c.checks}>
              {sections.map((s) => (
                <label key={s} className={c.check}>
                  <input
                    type="checkbox"
                    checked={scope.includes(s)}
                    onChange={() => setScope((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]))}
                    disabled={!canEdit}
                  />
                  {SECTION_LABELS[s]}
                </label>
              ))}
            </div>
          </div>
          <label className={c.field}>
            For
            <select className={c.input} id="grant-days" value={days} onChange={(e) => setDays(Number(e.target.value))} disabled={!canEdit}>
              <option value={7}>7 days</option>
              <option value={30}>30 days</option>
              <option value={90}>90 days</option>
            </select>
          </label>
          {error && <div className={`${styles.noticeBox} ${styles.noticeBoxError}`}>{error}</div>}
          <button type="submit" className={styles.btnPrimary} disabled={!canEdit || create.isPending || scope.length === 0}>
            {create.isPending ? <Loader2 size={14} className={styles.spin} aria-hidden /> : <Send size={14} aria-hidden />} Give access
          </button>
        </form>
      )}
    </div>
  );
}

function GrantList({ grants }: { grants: Grant[] }) {
  const confirm = useConfirm();
  const revoke = useRevokeGrant();
  if (grants.length === 0) return null;

  const stop = async (g: Grant) => {
    const ok = await confirm({
      title: `Stop ${g.consumerName} reading your passport?`,
      message: 'Their next request through CamDX is refused. This can’t be undone; give a new grant if needed.',
      confirmLabel: 'Revoke',
      tone: 'danger',
    });
    if (ok) revoke.mutate(g.id);
  };

  return (
    <div className={c.panel}>
      <div>
        <h3 className={c.panelTitle}>Who can read it</h3>
        <p className={c.panelNote}>Every request is logged here, allowed or refused.</p>
      </div>
      <div className={c.grants}>
        {grants.map((g) => (
          <div key={g.id} className={c.grant}>
            <div className={c.grantHead}>
              <div>
                <div className={c.grantName}>
                  {g.consumerName}{' '}
                  <span className={`${c.chip} ${g.state === 'active' ? c.chipOk : g.state === 'revoked' ? c.chipBad : ''}`}>
                    {g.state}
                  </span>
                </div>
                <div className={c.grantMeta}>
                  {g.consumerId} · {g.scope.map((s) => SECTION_LABELS[s]).join(', ')}
                  {g.purpose ? ` · ${g.purpose}` : ''}
                </div>
                <div className={c.grantMeta}>
                  {g.state === 'revoked' ? `Revoked ${stamp(g.revokedAt)}` : `Until ${stamp(g.expiresAt)}`}
                  {g.lastUsedAt ? ` · last read ${stamp(g.lastUsedAt)}` : ' · not read yet'}
                </div>
              </div>
              {g.state === 'active' && (
                <button type="button" className={c.revoke} onClick={() => stop(g)} disabled={revoke.isPending}>
                  Revoke
                </button>
              )}
            </div>
            {g.accesses.length > 0 && (
              <ul className={c.log}>
                {g.accesses.map((a) => (
                  <li key={`${a.at}-${a.requestId}`}>
                    <span className={c.logTime}>{stamp(a.at)}</span>
                    <span className={`${c.chip} ${a.ok ? c.chipOk : c.chipBad}`}>{a.ok ? 'allowed' : 'refused'}</span>
                    <span>{a.summary.replace(/ \(grant [^)]+\)/, '')}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Credit passport: the business's government-verified record, and the owner's control
 * over which lender reads it.
 */
export function PassportTab({ canEdit }: { canEdit: boolean }) {
  const { data, error, isLoading } = usePassport(true);

  if (isLoading) {
    return (
      <div className={c.empty}>
        <Loader2 size={18} className={styles.spin} aria-hidden /> Building your passport from MEF, MOC, MOT and MISTI…
      </div>
    );
  }
  if (error || !data) return <Problem message={(error as Error)?.message || 'Could not reach CamDX.'} />;

  return (
    <div className={c.passportGrid}>
      <PassportView p={data.passport} />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, minWidth: 0 }}>
        <GrantForm sections={data.sections} canEdit={canEdit} />
        <GrantList grants={data.grants} />
      </div>
    </div>
  );
}
