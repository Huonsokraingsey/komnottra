'use client';

import React from 'react';
import Link from 'next/link';
import {
  Clock,
  Camera,
  Upload,
  Receipt,
  Lightbulb,
  ChevronRight,
  Car,
  Store,
  ShoppingBag,
  Coffee,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import { CATEGORY_COLORS } from '@/types';
import styles from '@/app/page.module.css';

export default function DashboardHomePage() {
  const {
    currentUser,
    workspaceSettings,
    receipts,
    approvalQueue,
    isBaseUsd,
    totalSpendKhr,
    totalSpendUsd,
    exchangeRate,
    handleOpenEditReceipt,
    t,
  } = useWorkspace();

  const currentMonthYear = new Date().toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  }).toUpperCase();

  const approvedCount = receipts.filter(
    (r) => r.status === 'APPROVED' || r.status === 'REIMBURSED'
  ).length;

  const totalUsdPortion = receipts
    .filter((r) => r.currency === 'USD' && (r.status === 'APPROVED' || r.status === 'REIMBURSED'))
    .reduce((acc, r) => acc + r.total, 0);

  const totalKhrPortion = receipts
    .filter((r) => r.currency === 'KHR' && (r.status === 'APPROVED' || r.status === 'REIMBURSED'))
    .reduce((acc, r) => acc + r.total, 0);

  const currentCategories =
    workspaceSettings.expenseCodes && workspaceSettings.expenseCodes.length > 0
      ? workspaceSettings.expenseCodes
      : ['Meals', 'Transport', 'Office supplies', 'Utilities', 'Other'];

  const getCategorySpend = (catName: string) => {
    return receipts
      .filter(
        (r) =>
          (r.expenseCode || '').toLowerCase() === catName.toLowerCase() &&
          (r.status === 'APPROVED' || r.status === 'REIMBURSED')
      )
      .reduce((acc, r) => {
        if (isBaseUsd) {
          return acc + (r.currency === 'USD' ? r.total : r.total / exchangeRate);
        }
        return acc + (r.currency === 'USD' ? r.total * exchangeRate : r.total);
      }, 0);
  };

  const totalBaseSpend = isBaseUsd ? totalSpendUsd : totalSpendKhr;

  const getCategoryPct = (catName: string) => {
    if (totalBaseSpend <= 0) return 0;
    const catTotal = getCategorySpend(catName);
    return Math.round((catTotal / totalBaseSpend) * 100);
  };

  const getCategoryDotColor = (code: string | null) => {
    const idx = currentCategories.findIndex(
      (c) => c.toLowerCase() === (code || '').toLowerCase()
    );
    return idx >= 0 ? CATEGORY_COLORS[idx % CATEGORY_COLORS.length] : '#8C8075';
  };

  const formatReceiptAmount = (total: number, currency: string) => {
    if (currency === 'USD') {
      return `$${total.toFixed(2)}`;
    }
    return `${Math.round(total).toLocaleString()} ៛`;
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status) {
      case 'APPROVED':
        return styles.statusApproved;
      case 'REJECTED':
        return styles.statusRejected;
      case 'PENDING':
        return styles.statusPending;
      default:
        return styles.statusDraft;
    }
  };

  // Build donut background gradient
  let cumulativePct = 0;
  const gradientStops = currentCategories.map((cat, idx) => {
    const pct = getCategoryPct(cat);
    const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
    const start = cumulativePct;
    cumulativePct += pct;
    return `${color} ${start}% ${cumulativePct}%`;
  });

  const dynamicDonutBg =
    totalBaseSpend > 0 && gradientStops.length > 0
      ? `conic-gradient(${gradientStops.join(', ')})`
      : '#E8E2D9';

  const topCategory = currentCategories.reduce(
    (max, cat) => {
      const spend = getCategorySpend(cat);
      return spend > max.spend ? { name: cat, spend } : max;
    },
    { name: currentCategories[0] || 'General', spend: 0 }
  );

  const topCategoryPct = totalBaseSpend > 0 ? Math.round((topCategory.spend / totalBaseSpend) * 100) : 0;
  const topCategoryName = topCategory.name;

  return (
    <div className={styles.homeDashboardContainer}>
      {/* Top Section */}
      <div className={styles.dashboardTopGrid}>
        {/* Left Column */}
        <div className={styles.dashboardLeft}>
          <div className={styles.heroSpendCard}>
            <div className={styles.heroLabel}>
              {currentMonthYear} SPENDING ({isBaseUsd ? 'USD BASE' : 'KHR BASE'})
            </div>
            <div className={styles.heroAmount}>
              {isBaseUsd
                ? `$${totalSpendUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                : `${totalSpendKhr.toLocaleString()} ៛`}
            </div>
            <div className={styles.heroAmountSub}>
              {receipts.length === 0
                ? 'No expenses logged yet in this workspace'
                : isBaseUsd
                ? `Dual-currency total · Equiv. to ${Math.round(totalSpendKhr).toLocaleString()} ៛ · Includes ${Math.round(totalKhrPortion).toLocaleString()} ៛ in local cash receipts`
                : totalUsdPortion > 0
                ? `Dual-currency total · Includes $${totalUsdPortion.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD converted at active rate`
                : `All expenses tracked in real-time`}
            </div>
            <div className={styles.heroBottomRow}>
              <div className={styles.timeSavedPill}>
                <Clock size={13} /> {receipts.length > 0 ? `${Math.max(1, Math.round(receipts.length * 0.25))} hours of typing saved` : 'Live Dual-Currency Expense Engine'}
              </div>
              <div className={styles.heroPeriod}>{currentUser?.workspaceName || 'Active Workspace'}</div>
            </div>
          </div>

          <div className={styles.actionCardsRow}>
            <Link href="/scan" className={styles.actionCard} style={{ textDecoration: 'none' }}>
              <div className={styles.actionIconBubble}>
                <Camera size={20} color="#7A222B" />
              </div>
              <div>
                <div className={styles.actionTitle}>{t.scanReceipt}</div>
                <div className={styles.actionDesc}>{t.scanDesc}</div>
              </div>
            </Link>
            <Link href="/scan" className={styles.actionCard} style={{ textDecoration: 'none' }}>
              <div className={styles.actionIconBubble}>
                <Upload size={20} color="#7A222B" />
              </div>
              <div>
                <div className={styles.actionTitle}>{t.uploadFiles}</div>
                <div className={styles.actionDesc}>{t.uploadDesc}</div>
              </div>
            </Link>
          </div>
        </div>

        {/* Right Column */}
        <div className={styles.dashboardRight}>
          <div className={styles.metricsRow}>
            <div className={styles.metricCard}>
              <span className={styles.metricTitle}>{t.receiptsCount}</span>
              <span className={styles.metricNum}>{receipts.length}</span>
              <span className={styles.metricSub}>{receipts.length === 0 ? 'Empty workspace' : `${receipts.length} claims`}</span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricTitle}>{t.toReview}</span>
              <span className={styles.metricNum} style={{ color: '#D97706' }}>{approvalQueue.length}</span>
              <span className={styles.metricSub} style={{ color: '#8C8075' }}>{approvalQueue.length === 0 ? 'Zero pending' : t.openApprovals}</span>
            </div>
            <div className={styles.metricCard}>
              <span className={styles.metricTitle}>{t.approved}</span>
              <span className={styles.metricNum} style={{ color: '#15803D' }}>{approvedCount}</span>
              <span className={styles.metricSub}>{receipts.length === 0 ? '0 approved' : `${Math.round((approvedCount / (receipts.length || 1)) * 100)}% approved`}</span>
            </div>
          </div>

          <div className={styles.categoryCard}>
            <div className={styles.categoryTitle}>{t.spendingByCategory}</div>

            <div className={styles.donutVisualArea}>
              <div className={styles.donutCircleMock} style={{ background: dynamicDonutBg }}>
                <div className={styles.donutCenterHole}>
                  <span className={styles.donutCenterNum}>
                    {receipts.length === 0
                      ? (isBaseUsd ? '$0.00' : '0 ៛')
                      : isBaseUsd
                      ? totalSpendUsd >= 1000
                        ? `$${(totalSpendUsd / 1000).toFixed(1)}k`
                        : `$${totalSpendUsd.toFixed(2)}`
                      : totalSpendKhr >= 1000000
                      ? `${(totalSpendKhr / 1000000).toFixed(2)}M`
                      : totalSpendKhr > 0
                      ? `${(totalSpendKhr / 1000).toFixed(0)}k ៛`
                      : '0 ៛'}
                  </span>
                  <span className={styles.donutCenterSub}>
                    {receipts.length === 0
                      ? 'Zero spend'
                      : isBaseUsd
                      ? 'USD Base Total'
                      : t.rielTotal}
                  </span>
                </div>
              </div>

              <div className={styles.categoryLegend}>
                {currentCategories.map((cat, idx) => {
                  const color = CATEGORY_COLORS[idx % CATEGORY_COLORS.length];
                  return (
                    <div key={cat} className={styles.legendRow}>
                      <div className={styles.legendLeft}>
                        <div className={styles.legendDot} style={{ background: color }} />
                        <span>{cat}</span>
                      </div>
                      <span className={styles.legendPct}>{getCategoryPct(cat)}%</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.categoryTip}>
              <Lightbulb size={16} color="#D97706" style={{ flexShrink: 0, marginTop: '2px' }} />
              <span>
                {totalSpendKhr === 0
                  ? `Live dual-currency engine: expenses automatically convert using your active exchange rate.`
                  : `Highest spending category is ${topCategoryName} representing ${topCategoryPct}% of total claims.`}
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Section: Recent Receipts */}
      <div className={styles.recentCard}>
        <div className={styles.recentCardHeader}>
          <div className={styles.recentTitle}>{t.recentReceipts}</div>
          <Link href="/reports" className={styles.seeAllLink} style={{ textDecoration: 'none' }}>
            {t.seeAll}
          </Link>
        </div>

        <div className={styles.recentTableWrapper}>
          {receipts.length > 0 && (
            <div className={styles.recentTableHeader}>
              <div>RECEIPT &amp; VENDOR</div>
              <div>DATE</div>
              <div>CATEGORY</div>
              <div className={styles.recentTableHeaderColRight}>AMOUNT</div>
              <div className={styles.recentTableHeaderColCenter}>STATUS</div>
              <div></div>
            </div>
          )}

          <div className={styles.receiptItemList}>
            {receipts.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '40px 16px', color: '#8C8075' }}>
                <div style={{ display: 'flex', justifyContent: 'center', marginBottom: '10px' }}>
                  <Receipt size={38} color="#8C8075" />
                </div>
                <div style={{ fontWeight: 700, color: '#1F1916', fontSize: '15px' }}>No receipts submitted yet</div>
                <div style={{ fontSize: '12px', marginTop: '6px', maxWidth: '380px', margin: '6px auto 0 auto', lineHeight: 1.5 }}>
                  Your workspace is ready. Snap a receipt using your phone camera, upload a photo/PDF, or invite team members to submit claims.
                </div>
                <Link
                  href="/scan"
                  className={styles.btnApproveReport}
                  style={{ textDecoration: 'none', margin: '16px auto 0 auto', width: 'auto', padding: '8px 20px', fontSize: '13px', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
                >
                  <Camera size={14} /> Scan First Receipt
                </Link>
              </div>
            ) : (
              receipts.slice(0, 6).map((r) => (
                <div
                  key={r.id}
                  className={styles.receiptItemRow}
                  onClick={() => handleOpenEditReceipt(r)}
                  title="Click to view image and edit receipt info"
                >
                  {/* Col 1 */}
                  <div className={styles.receiptItemLeft}>
                    <div className={styles.merchantIcon} style={{ color: '#7A222B' }}>
                      {r.payee.includes('PassApp') ? <Car size={18} /> : r.payee.includes('Shop') ? <Store size={18} /> : r.payee.includes('Supermarket') ? <ShoppingBag size={18} /> : <Coffee size={18} />}
                    </div>
                    <div className={styles.merchantInfo}>
                      <div className={styles.merchantName}>{r.payee}</div>
                      <div className={styles.receiptMeta}>{r.description || r.receiptNo || 'Receipt Claim'}</div>
                    </div>
                  </div>

                  {/* Col 2 */}
                  <div className={styles.receiptDateCol}>
                    {r.date || '—'}
                  </div>

                  {/* Col 3 */}
                  <div>
                    <span className={styles.receiptCategoryBadge}>
                      <span style={{ width: 6, height: 6, borderRadius: '50%', background: getCategoryDotColor(r.expenseCode), flexShrink: 0 }} />
                      {r.expenseCode || 'General'}
                    </span>
                  </div>

                  {/* Col 4 */}
                  <div className={styles.receiptAmountCol}>
                    {formatReceiptAmount(r.total, r.currency)}
                  </div>

                  {/* Col 5 */}
                  <div className={styles.receiptStatusCol}>
                    <span className={`${styles.statusBadge} ${getStatusBadgeClass(r.status)}`}>
                      {r.status}
                    </span>
                  </div>

                  {/* Col 6 */}
                  <div className={styles.receiptRowChevron}>
                    <ChevronRight size={16} />
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

