'use client';

import { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search } from 'lucide-react';
import { useAdminCustomers, type CustomerFilters } from '@/hooks/useAdmin';
import { LoadError, Loading, PlanTag, StatusTag, day, limit, when } from '@/components/admin/parts';
import ds from '@/styles/dashboard.module.css';
import styles from '@/styles/admin.module.css';

const PLANS = [
  ['', 'All plans'],
  ['FREE', 'Free'],
  ['SMART', 'Smart'],
  ['GROWTH', 'Growth'],
  ['ENTERPRISE', 'Enterprise'],
] as const;

const STATUSES = [
  ['', 'Any status'],
  ['active', 'Active'],
  ['due_soon', 'Due soon'],
  ['ended', 'Ended'],
  ['free', 'Free'],
] as const;

function CustomersList() {
  const router = useRouter();
  const params = useSearchParams();
  const [filters, setFilters] = useState<CustomerFilters>({
    q: params.get('q') ?? '',
    plan: params.get('plan') ?? '',
    status: params.get('status') ?? '',
  });
  const [typed, setTyped] = useState(filters.q);

  // Search after a short pause in typing, not on every key.
  useEffect(() => {
    const t = setTimeout(() => setFilters((f) => (f.q === typed.trim() ? f : { ...f, q: typed.trim() })), 300);
    return () => clearTimeout(t);
  }, [typed]);

  // Keep the filters in the address, so the list can be reloaded or shared as is.
  useEffect(() => {
    const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v) as [string, string][]);
    router.replace(query.size ? `/admin/customers?${query}` : '/admin/customers', { scroll: false });
  }, [filters, router]);

  const { data, error, isPending, isFetching } = useAdminCustomers(filters);

  return (
    <div className={styles.page}>
      <div>
        <h1 className={styles.title}>Customers</h1>
        <p className={styles.subtitle}>
          {data ? `${data.length} account${data.length === 1 ? '' : 's'}` : 'Everyone who has signed in'}
          {isFetching && !isPending ? ' · updating…' : ''}
        </p>
      </div>

      <div className={styles.filters}>
        <label className={styles.searchBox}>
          <Search size={15} aria-hidden />
          <input
            type="search"
            className={styles.searchInput}
            placeholder="Search name or email"
            aria-label="Search name or email"
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
          />
        </label>
        <select
          className={`${ds.formInput} ${styles.filterSelect}`}
          aria-label="Plan"
          value={filters.plan}
          onChange={(e) => setFilters((f) => ({ ...f, plan: e.target.value }))}
        >
          {PLANS.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select
          className={`${ds.formInput} ${styles.filterSelect}`}
          aria-label="Status"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          {STATUSES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      {isPending ? (
        <Loading />
      ) : !data ? (
        <LoadError error={error} />
      ) : data.length === 0 ? (
        <div className={styles.empty}>No accounts match.</div>
      ) : (
        <div className={styles.custList} role="table" aria-label="Customers">
          <div className={`${styles.custRow} ${styles.custHead}`} role="row">
            <span role="columnheader">Customer</span>
            <span role="columnheader">Plan</span>
            <span role="columnheader">Renews / ended</span>
            <span role="columnheader">Receipts</span>
            <span role="columnheader">Workspaces</span>
            <span role="columnheader">Signed up</span>
          </div>
          {data.map((c) => (
            <Link key={c.id} href={`/admin/customers/${c.id}`} className={styles.custRow} role="row">
              <span className={styles.custWho} role="cell">
                <span className={styles.customerName}>{c.name}</span>
                <span className={styles.customerEmail}>{c.email}</span>
              </span>
              <span className={styles.custPlan} role="cell">
                <PlanTag plan={c.plan} name={c.planName} /> <StatusTag status={c.status} />
                {c.hasDeal && <span className={styles.customMark} title="Enterprise deal">deal</span>}
              </span>
              <span className={styles.custCell} role="cell">
                <span className={styles.cellLabel}>Renews</span>
                {c.renewsOn ? day(c.renewsOn) : c.endedOn ? `ended ${day(c.endedOn)}` : 'Never'}
              </span>
              <span className={styles.custCell} role="cell">
                <span className={styles.cellLabel}>Receipts</span>
                {c.receiptsUsed.toLocaleString('en-US')} / {limit(c.receiptLimit)}
              </span>
              <span className={styles.custCell} role="cell">
                <span className={styles.cellLabel}>Workspaces</span>
                {c.workspaces} / {limit(c.workspaceLimit)}
              </span>
              <span className={styles.custCell} role="cell">
                <span className={styles.cellLabel}>Signed up</span>
                {when(c.signedUpAt).split(',')[0]}
              </span>
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

export default function AdminCustomersPage() {
  return (
    <Suspense fallback={<Loading />}>
      <CustomersList />
    </Suspense>
  );
}
