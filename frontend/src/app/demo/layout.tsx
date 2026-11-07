'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  Home,
  Camera,
  CheckSquare,
  FileSpreadsheet,
  Settings,
  RotateCcw,
  LogIn,
  X,
  ExternalLink,
  ShieldCheck,
  CheckCircle,
} from 'lucide-react';
import { ReceiptIcon } from '@/components/ReceiptIcon';
import { DemoProvider, useDemo } from '@/context/DemoContext';
import styles from './demo.module.css';

function DemoModal() {
  const { selectedReceiptForModal, setSelectedReceiptForModal } = useDemo();

  if (!selectedReceiptForModal) return null;

  const r = selectedReceiptForModal;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(0,0,0,0.6)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1000,
        padding: '16px',
        backdropFilter: 'blur(3px)',
      }}
      onClick={() => setSelectedReceiptForModal(null)}
    >
      <div
        style={{
          background: '#FFFFFF',
          borderRadius: '16px',
          width: '100%',
          maxWidth: '560px',
          maxHeight: '90vh',
          overflowY: 'auto',
          boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
          padding: '24px',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: '16px' }}>
          <div>
            <div style={{ display: 'flex', gap: '6px', marginBottom: '6px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: r.type === 'INCOME' ? '#E6F4EA' : '#FCE8E6',
                  color: r.type === 'INCOME' ? '#0F766E' : '#7A222B',
                  display: 'inline-block',
                }}
              >
                {r.type === 'INCOME' ? 'Income' : 'Expense'}
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  padding: '3px 8px',
                  borderRadius: '6px',
                  background: r.status === 'APPROVED' ? '#E6F4EA' : '#FEF3C7',
                  color: r.status === 'APPROVED' ? '#137333' : '#B45309',
                  display: 'inline-block',
                }}
              >
                {r.status}
              </span>
            </div>
            <h2 style={{ fontSize: '20px', fontWeight: 800, margin: 0, color: '#1F1916' }}>{r.payee}</h2>
            <div style={{ fontSize: '13px', color: '#8C8075', marginTop: '2px' }}>
              Receipt #{r.receiptNo || '—'} · {r.date}
            </div>
          </div>
          <button
            onClick={() => setSelectedReceiptForModal(null)}
            style={{ background: '#F4EFE6', border: 'none', borderRadius: '50%', width: '32px', height: '32px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Photo Preview if available */}
        {r.imageUrl && (
          <div style={{ background: '#F8F5EE', borderRadius: '12px', padding: '12px', textAlign: 'center', marginBottom: '18px', border: '1px solid #EFE8DE' }}>
            <img
              src={r.imageUrl}
              alt="Receipt Preview"
              style={{ maxHeight: '220px', maxWidth: '100%', objectFit: 'contain', borderRadius: '8px' }}
            />
          </div>
        )}

        {/* Detailed Fields */}
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '18px', background: '#FAF7F2', padding: '14px', borderRadius: '10px' }}>
          <div>
            <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>Total Amount</div>
            <div style={{ fontSize: '18px', fontWeight: 800, color: r.type === 'INCOME' ? '#0D9488' : '#7A222B' }}>
              {r.type === 'INCOME' ? '+' : '-'}{r.currency === 'USD' ? `$${r.total.toFixed(2)}` : `${r.total.toLocaleString()} ៛`}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>VAT (10%)</div>
            <div style={{ fontSize: '14px', fontWeight: 700, color: '#1F1916' }}>
              {r.currency === 'USD' ? `$${(r.vat || 0).toFixed(2)}` : `${(r.vat || 0).toLocaleString()} ៛`}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>Vendor TIN</div>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#0D9488', display: 'flex', alignItems: 'center', gap: '4px' }}>
              <ShieldCheck size={14} /> {r.vendorTin || 'N/A'}
            </div>
          </div>
          <div>
            <div style={{ fontSize: '11px', color: '#8C8075', fontWeight: 600 }}>Category</div>
            <div style={{ fontSize: '13px', fontWeight: 700, color: '#1F1916' }}>{r.expenseCode || 'General'}</div>
          </div>
        </div>

        {/* Description / Notes */}
        {r.description && (
          <div style={{ marginBottom: '18px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: '#8C8075', marginBottom: '4px' }}>Description & Items</div>
            <div style={{ fontSize: '13px', color: '#1F1916', background: '#FFFFFF', border: '1px solid #EFE8DE', padding: '10px 12px', borderRadius: '8px' }}>
              {r.description}
            </div>
          </div>
        )}

        <div style={{ borderTop: '1px solid #EFE8DE', paddingTop: '14px', display: 'flex', justifyContent: 'flex-end' }}>
          <button
            onClick={() => setSelectedReceiptForModal(null)}
            style={{
              background: '#7A222B',
              color: '#FFFFFF',
              border: 'none',
              padding: '8px 18px',
              borderRadius: '8px',
              fontSize: '13px',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

function DemoShellContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { pendingCount, resetDemoData } = useDemo();

  return (
    <div className={styles.demoShell}>
      {/* Top Demo Banner */}
      <div className={styles.topBanner}>
        <div className={styles.bannerLeft}>
          <span className={styles.bannerPill}>LIVE DEMO SANDBOX</span>
        </div>
        <div className={styles.bannerActions}>
          <button
            type="button"
            className={styles.bannerResetBtn}
            onClick={() => {
              if (confirm('Clear all demo receipts and reset the ledger?')) {
                resetDemoData();
              }
            }}
          >
            <RotateCcw size={13} />
            <span className={styles.bannerBtnTextFull}>Clear Demo Data</span>
            <span className={styles.bannerBtnTextShort}>Clear</span>
          </button>
          <Link href="/login" className={styles.bannerLoginBtn}>
            <LogIn size={13} />
            <span className={styles.bannerBtnTextFull}>Sign In to Real App</span>
            <span className={styles.bannerBtnTextShort}>Sign In</span>
          </Link>
        </div>
      </div>

      {/* Main Navbar */}
      <header className={styles.navbar}>
        <div className={styles.navContainer}>
          <Link href="/demo/home" className={styles.brandLink}>
            <div className={styles.logoIcon}>
              <ReceiptIcon size={26} />
            </div>
            <div className={styles.brandText}>
              <span className={styles.brandName}>Komnottra</span>
              <span className={styles.brandSub}>កំណត់ត្រា · Demo Sandbox</span>
            </div>
          </Link>

          <nav className={styles.navMenu}>
            <Link
              href="/demo/home"
              className={`${styles.navItem} ${pathname === '/demo/home' || pathname === '/demo' ? styles.navItemActive : ''}`}
            >
              <Home size={16} /> Dashboard
            </Link>

            <Link
              href="/demo/scan"
              className={`${styles.navItem} ${pathname === '/demo/scan' ? styles.navItemActive : ''}`}
            >
              <Camera size={16} /> Scan Receipt
            </Link>

            <Link
              href="/demo/approvals"
              className={`${styles.navItem} ${pathname === '/demo/approvals' ? styles.navItemActive : ''}`}
            >
              <CheckSquare size={16} /> Approvals
              {pendingCount > 0 && <span className={styles.badgePill}>{pendingCount}</span>}
            </Link>

            <Link
              href="/demo/reports"
              className={`${styles.navItem} ${pathname === '/demo/reports' ? styles.navItemActive : ''}`}
            >
              <FileSpreadsheet size={16} /> Reports & Excel
            </Link>

            <Link
              href="/demo/settings"
              className={`${styles.navItem} ${pathname === '/demo/settings' ? styles.navItemActive : ''}`}
            >
              <Settings size={16} /> Settings
            </Link>
          </nav>
        </div>
      </header>

      {/* Main Page Area */}
      <main className={styles.mainContent}>{children}</main>

      {/* Mobile Bottom Tabs */}
      <nav className={styles.mobileTabs}>
        <Link
          href="/demo/home"
          className={`${styles.mobileTabItem} ${pathname === '/demo/home' || pathname === '/demo' ? styles.mobileTabItemActive : ''}`}
        >
          <Home size={19} />
          <span>Home</span>
        </Link>

        <Link
          href="/demo/approvals"
          className={`${styles.mobileTabItem} ${pathname === '/demo/approvals' ? styles.mobileTabItemActive : ''}`}
        >
          <div className={styles.tabIconWrapper}>
            <CheckSquare size={19} />
            {pendingCount > 0 && <span className={styles.mobileBadge}>{pendingCount}</span>}
          </div>
          <span>Approvals</span>
        </Link>

        <Link
          href="/demo/scan"
          className={`${styles.mobileTabCenter} ${pathname === '/demo/scan' ? styles.mobileTabCenterActive : ''}`}
        >
          <div className={styles.mobileTabCenterIcon}>
            <Camera size={22} />
          </div>
          <span>Scan</span>
        </Link>

        <Link
          href="/demo/reports"
          className={`${styles.mobileTabItem} ${pathname === '/demo/reports' ? styles.mobileTabItemActive : ''}`}
        >
          <FileSpreadsheet size={19} />
          <span>Reports</span>
        </Link>

        <Link
          href="/demo/settings"
          className={`${styles.mobileTabItem} ${pathname === '/demo/settings' ? styles.mobileTabItemActive : ''}`}
        >
          <Settings size={19} />
          <span>Settings</span>
        </Link>
      </nav>

      {/* Global Demo Modals */}
      <DemoModal />
    </div>
  );
}

export default function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <DemoProvider>
      <DemoShellContent>{children}</DemoShellContent>
    </DemoProvider>
  );
}

