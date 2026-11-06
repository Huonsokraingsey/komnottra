'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Menu,
  Bell,
  Building2,
  Users,
  Settings,
  LogOut,
  Shield,
  User,
  Copy,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export function Header() {
  const {
    currentUser,
    workspaceSettings,
    setWorkspaceSettings,
    approvalQueue,
    setIsMobileSidebarOpen,
    handleLogout,
    getUserInitials,
    setSettingsNotice,
    t,
  } = useWorkspace();

  const [showUserMenu, setShowUserMenu] = useState<boolean>(false);
  const [headerRateInput, setHeaderRateInput] = useState<string>(
    String(workspaceSettings.exchangeRate || 4100)
  );

  const isOwner = currentUser?.role === 'OWNER';

  const currentFullDate = new Date().toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

  const handleToggleBaseCurrency = async (curr: 'KHR' | 'USD') => {
    if (!isOwner) {
      alert('Only Company Owners can change the base reporting currency.');
      return;
    }
    const updated = { ...workspaceSettings, baseCurrency: curr };
    setWorkspaceSettings(updated);
    try {
      await fetch('/api/workspace', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ baseCurrency: curr }),
      });
      setSettingsNotice(`Master reporting currency set to ${curr}.`);
    } catch (err) {
      console.error('Failed to update base currency:', err);
    }
  };

  const handleUpdateExchangeRate = async (newRate: number) => {
    if (!isOwner) {
      alert('Only Company Owners can update the operational exchange rate.');
      setHeaderRateInput(String(workspaceSettings.exchangeRate || 4100));
      return;
    }
    try {
      await fetch('/api/workspace', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ exchangeRate: newRate, rateMode: 'MANUAL' }),
      });
      setWorkspaceSettings((prev) => ({ ...prev, exchangeRate: newRate, rateMode: 'MANUAL' }));
      setSettingsNotice(`Exchange rate set to 1 USD = ${newRate.toLocaleString()} KHR.`);
    } catch (err) {
      console.error('Failed to update exchange rate:', err);
    }
  };

  return (
    <header className={styles.pageHeader}>
      <div className={styles.headerLeftArea}>
        <button
          type="button"
          className={styles.mobileMenuToggle}
          onClick={() => setIsMobileSidebarOpen(true)}
          aria-label="Open navigation menu"
        >
          <Menu size={22} />
        </button>
      </div>

      <div className={styles.headerTitles}>
        <div className={styles.headerDate}>{currentFullDate}</div>
        <h1 className={styles.headerTitle}>
          {t.greeting}, {currentUser?.name?.split(' ')[0] || currentUser?.email?.split('@')[0] || 'User'}
        </h1>
      </div>

      <div className={styles.headerRightControls}>
        {/* Currency Switch */}
        <div className={styles.headerCurrencySwitch} title="Toggle base reporting currency">
          <button
            type="button"
            className={`${styles.headerCurrBtn} ${workspaceSettings.baseCurrency === 'KHR' ? styles.headerCurrBtnActive : ''}`}
            onClick={() => handleToggleBaseCurrency('KHR')}
          >
            <span className={styles.headerCurrSymbol}>៛</span>
            <span>Riel</span>
          </button>
          <button
            type="button"
            className={`${styles.headerCurrBtn} ${workspaceSettings.baseCurrency === 'USD' ? styles.headerCurrBtnActive : ''}`}
            onClick={() => handleToggleBaseCurrency('USD')}
          >
            <span className={styles.headerCurrSymbol}>$</span>
            <span>USD</span>
          </button>
        </div>

        {/* Live Exchange Rate Box */}
        <div className={styles.headerRateBox} title="Active exchange rate (KHR per 1 USD)">
          <span className={styles.headerRateLabel}>1$ =</span>
          <input
            type="number"
            min="1"
            step="any"
            className={styles.headerRateInput}
            value={headerRateInput}
            onChange={(e) => {
              setHeaderRateInput(e.target.value);
              const val = parseFloat(e.target.value);
              if (!isNaN(val) && val > 0) {
                setWorkspaceSettings((prev) => ({ ...prev, exchangeRate: val }));
              }
            }}
            onBlur={() => {
              const val = parseFloat(headerRateInput);
              if (!isNaN(val) && val > 0) {
                handleUpdateExchangeRate(val);
              } else {
                setHeaderRateInput(String(workspaceSettings.exchangeRate || 4100));
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <span className={styles.headerRateUnit}>៛</span>
        </div>

        {/* Notifications */}
        <button
          type="button"
          className={styles.iconCircleBtn}
          onClick={() => alert(`${approvalQueue.length} open approvals pending review.`)}
          title="Notifications"
        >
          <Bell size={16} />
        </button>

        {/* User Profile Pill & Dropdown */}
        <div className={styles.desktopProfileWrapper} style={{ position: 'relative' }}>
          <button
            type="button"
            className={styles.userProfileBtn}
            onClick={() => setShowUserMenu(!showUserMenu)}
          >
            <div className={styles.userAvatar} style={{ width: '32px', height: '32px', fontSize: '12px' }}>
              {getUserInitials(currentUser)}
            </div>
            <div className={styles.userProfileMeta}>
              <span style={{ fontSize: '12px', fontWeight: 700, color: '#1F1916' }}>
                {currentUser?.name || currentUser?.email?.split('@')[0] || 'User'}
              </span>
              <span
                style={{
                  fontSize: '10px',
                  color: isOwner ? '#7A222B' : '#0D9488',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                }}
              >
                {isOwner ? <Shield size={10} /> : <User size={10} />}
                {isOwner ? 'Owner' : 'Staff'}
              </span>
            </div>
          </button>

          {showUserMenu && (
            <div
              style={{
                position: 'absolute',
                right: 0,
                top: '46px',
                background: '#FFFFFF',
                border: '1px solid #EFE8DE',
                borderRadius: '16px',
                boxShadow: '0 12px 32px rgba(0,0,0,0.12)',
                width: '260px',
                padding: '14px',
                zIndex: 100,
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <div style={{ borderBottom: '1px solid #EFE8DE', paddingBottom: '10px' }}>
                <div style={{ fontSize: '11px', color: '#8C8075' }}>Signed in with Google</div>
                <div style={{ fontSize: '13px', fontWeight: 700, color: '#1F1916' }}>{currentUser?.email}</div>
                <div style={{ fontSize: '11px', color: '#7A222B', marginTop: '2px', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                  <Building2 size={12} /> {currentUser?.workspaceName}
                </div>
                {currentUser?.inviteCode && (
                  <div
                    style={{
                      marginTop: '8px',
                      background: '#FFF8E6',
                      padding: '6px 10px',
                      borderRadius: '8px',
                      fontSize: '11px',
                      fontWeight: 700,
                      color: '#B45309',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      navigator.clipboard.writeText(currentUser.inviteCode || '');
                      alert(`Invite Code ${currentUser.inviteCode} copied! Share with employees to join.`);
                    }}
                  >
                    <span>Code: {currentUser.inviteCode}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}><Copy size={12} /> Copy</span>
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingTop: '4px' }}>
                <Link
                  href="/team"
                  style={{
                    textDecoration: 'none',
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: '#1F1916',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onClick={() => setShowUserMenu(false)}
                >
                  <Users size={14} /> Manage Team & Invites
                </Link>

                <Link
                  href="/settings"
                  style={{
                    textDecoration: 'none',
                    textAlign: 'left',
                    padding: '8px 10px',
                    borderRadius: '8px',
                    fontSize: '13px',
                    fontWeight: 600,
                    color: '#1F1916',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onClick={(e) => {
                    if (!isOwner) {
                      e.preventDefault();
                      alert('Workspace settings are managed by Company Owners.');
                      return;
                    }
                    setShowUserMenu(false);
                  }}
                >
                  <Settings size={14} /> Workspace Settings
                </Link>
              </div>

              <div style={{ borderTop: '1px solid #EFE8DE', paddingTop: '8px', marginTop: '4px' }}>
                <button
                  type="button"
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '8px 10px',
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '13px',
                    cursor: 'pointer',
                    color: '#DC2626',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                  onClick={handleLogout}
                >
                  <LogOut size={14} /> Sign Out
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

export default Header;

