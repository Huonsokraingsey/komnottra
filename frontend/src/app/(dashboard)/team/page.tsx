'use client';

import React from 'react';
import {
  Users,
  RefreshCw,
  Copy,
  Link as LinkIcon,
  Shield,
  User,
} from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export default function TeamPage() {
  const {
    currentUser,
    workspaceSettings,
    members,
    fetchMembers,
    isRefreshingMembers,
    handleRemoveMember,
  } = useWorkspace();

  const isOwner = currentUser?.role === 'OWNER';

  return (
    <div className={styles.teamContainer}>
      <div>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
          <div>
            <h2 style={{ fontFamily: 'var(--font-primary)', fontSize: '28px', fontWeight: 800, letterSpacing: '-0.02em', color: '#1F1916', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={24} /> Team &amp; Workspace Members
            </h2>
            <p style={{ fontSize: '13px', color: '#8C8075', margin: '4px 0 0 0' }}>
              Manage company members and share your workspace invite code or direct link to collaborate.
            </p>
          </div>

          <button
            type="button"
            className={styles.btnOutlineWarm}
            onClick={fetchMembers}
            disabled={isRefreshingMembers}
            title="Sync and refresh active team members"
          >
            <RefreshCw size={14} className={isRefreshingMembers ? styles.spinning : ''} />
            <span>{isRefreshingMembers ? 'Syncing...' : 'Refresh Members'}</span>
          </button>
        </div>
      </div>

      {/* Invite Code & Shareable Link Banner */}
      <div className={styles.inviteCodeBanner}>
        <div className={styles.inviteBannerLeft}>
          <div style={{ fontSize: '12px', textTransform: 'uppercase', letterSpacing: '0.08em', color: '#E8BA5A', fontWeight: 700 }}>
            Company Workspace Invite Access
          </div>
          <div style={{ fontSize: '18px', fontWeight: 700 }}>
            {currentUser?.workspaceName || 'Your Company Workspace'}
          </div>
          <div style={{ fontSize: '12px', color: '#E2D9CD', marginTop: '2px' }}>
            Share this code or direct link with team members to join with their Google account.
          </div>
        </div>

        <div className={styles.inviteBannerCodeGroup}>
          <div className={styles.inviteCodeBadge}>
            {currentUser?.inviteCode || workspaceSettings.inviteCode || '—'}
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
            <button
              type="button"
              className={styles.btnCopyWhite}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              onClick={() => {
                const code = currentUser?.inviteCode || workspaceSettings.inviteCode;
                if (code) {
                  navigator.clipboard.writeText(code);
                  alert(`Invite code "${code}" copied to clipboard!`);
                } else {
                  alert('Invite code is being generated or synchronized.');
                }
              }}
            >
              <Copy size={13} /> Copy Code
            </button>
            <button
              type="button"
              className={styles.btnCopyWhite}
              style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}
              onClick={() => {
                const code = currentUser?.inviteCode || workspaceSettings.inviteCode;
                if (code) {
                  const url = `${window.location.origin}/login?invite=${code}`;
                  navigator.clipboard.writeText(url);
                  alert(`Invite link copied to clipboard!\n${url}`);
                } else {
                  alert('Invite link unavailable until workspace is loaded.');
                }
              }}
            >
              <LinkIcon size={13} /> Copy Direct Link
            </button>
          </div>
        </div>
      </div>

      {/* Active Members Card */}
      <div className={styles.settingsCard} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        <div className={styles.settingsCardHeader}>
          <div>
            <div className={styles.settingsCardTitle}>Active Members ({members.length})</div>
            <div className={styles.settingsCardDesc}>
              Colleagues currently collaborating in this workspace.
            </div>
          </div>
        </div>

        <div className={styles.membersList}>
          {members.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px', color: '#8C8075', fontSize: '13px' }}>
              No members loaded. Click Refresh to synchronize.
            </div>
          ) : (
            members.map((member) => {
              const initials = member.name
                ? member.name.split(' ').map((n: string) => n[0]).join('').slice(0, 2).toUpperCase()
                : member.email.slice(0, 2).toUpperCase();
              const isSelf = member.id === currentUser?.userId;

              return (
                <div key={member.id} className={styles.memberRow}>
                  <div className={styles.memberLeft}>
                    <div className={styles.memberAvatar}>{initials}</div>
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                        <span className={styles.memberName}>{member.name || member.email.split('@')[0]}</span>
                        {isSelf && (
                          <span style={{ fontSize: '10px', background: '#F5EFE6', color: '#7A222B', padding: '1px 6px', borderRadius: '6px', fontWeight: 700 }}>
                            YOU
                          </span>
                        )}
                      </div>
                      <div className={styles.memberEmail}>{member.email}</div>
                      {member.department && (
                        <div style={{ fontSize: '11px', color: '#A3968A', marginTop: '2px' }}>
                          Dept: {member.department}
                        </div>
                      )}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <span className={`${styles.memberRoleBadge} ${member.role === 'OWNER' ? styles.memberRoleOwner : styles.memberRoleMember}`} style={{ display: 'inline-flex', alignItems: 'center', gap: '4px' }}>
                      {member.role === 'OWNER' ? <Shield size={11} /> : <User size={11} />}
                      {member.role === 'OWNER' ? 'Owner' : 'Member'}
                    </span>

                    {isOwner && !isSelf && (
                      <button
                        type="button"
                        className={styles.btnDangerSm}
                        onClick={() => handleRemoveMember(member.id)}
                        title="Remove user from workspace"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

