'use client';

import { useEffect, useState } from 'react';
import { BadgePercent, BookOpenCheck, IdCard, Lock, ReceiptText } from 'lucide-react';
import { useCurrentUser } from '@/hooks/useSession';
import styles from '@/styles/dashboard.module.css';
import dash from '@/components/dashboard/Dashboard.module.css';
import { InvoicesTab } from '@/components/camdx/InvoicesTab';
import { VatTab } from '@/components/camdx/VatTab';
import { PricesTab } from '@/components/camdx/PricesTab';
import { PassportTab } from '@/components/camdx/PassportTab';
import c from '@/components/camdx/Camdx.module.css';

const TABS = [
  { id: 'vat', label: 'VAT refund', icon: ReceiptText },
  { id: 'invoices', label: 'GDT invoices', icon: BookOpenCheck },
  { id: 'prices', label: 'Fair price', icon: BadgePercent },
  { id: 'passport', label: 'Credit passport', icon: IdCard },
] as const;
type Tab = (typeof TABS)[number]['id'];

const isTab = (v: string): v is Tab => TABS.some((t) => t.id === v);

/**
 * CamDX data: government records put to work for the business. Owners only, since it's
 * the company's own tax record. The open tab follows the URL hash (#vat, #prices…).
 */
export default function CamdxPage() {
  const { currentUser } = useCurrentUser();
  const [tab, setTab] = useState<Tab>('vat');

  useEffect(() => {
    const fromHash = () => {
      const h = window.location.hash.slice(1);
      if (isTab(h)) setTab(h);
    };
    fromHash();
    window.addEventListener('hashchange', fromHash);
    return () => window.removeEventListener('hashchange', fromHash);
  }, []);

  const open = (id: Tab) => {
    setTab(id);
    history.replaceState(null, '', `#${id}`);
  };

  const isOwner = currentUser?.role === 'OWNER';
  const canEdit = isOwner && !currentUser?.workspaceLocked;

  return (
    <div className={styles.queuePage}>
      <div className={styles.pageHeader}>
        <div>
          <h1 className={styles.pageTitle}>CamDX data</h1>
          <p className={styles.pageSubtitle}>Government data put to work for your business, through CamDX.</p>
        </div>
      </div>

      {!isOwner ? (
        <div className={c.problem}>
          <Lock size={18} aria-hidden style={{ flex: 'none', marginTop: 2 }} />
          <div>This is the company&apos;s own tax record, so only workspace owners can open it.</div>
        </div>
      ) : (
        <>
          <div className={dash.segmented} role="tablist" aria-label="CamDX data" style={{ alignSelf: 'flex-start' }}>
            {TABS.map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                className={`${dash.segment} ${tab === id ? dash.segmentActive : ''}`}
                onClick={() => open(id)}
              >
                <Icon size={13} aria-hidden style={{ verticalAlign: -2, marginRight: 5 }} />
                {label}
              </button>
            ))}
          </div>
          {tab === 'vat' && <VatTab canEdit={canEdit} />}
          {tab === 'invoices' && <InvoicesTab canEdit={canEdit} />}
          {tab === 'prices' && <PricesTab />}
          {tab === 'passport' && <PassportTab canEdit={canEdit} />}
        </>
      )}
    </div>
  );
}
