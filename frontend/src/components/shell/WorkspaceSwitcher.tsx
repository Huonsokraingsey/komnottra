'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Check, Lock, Plus } from 'lucide-react';
import { useAuthActions } from '@/hooks/useSession';
import type { CurrentUser } from '@/types';
import styles from '@/styles/dashboard.module.css';

/** The user's workspaces: switch between them, or start a new one. */
export function WorkspaceSwitcher({ currentUser, onDone }: { currentUser: CurrentUser; onDone: () => void }) {
  const router = useRouter();
  const { switchWorkspace } = useAuthActions();
  const [switchingId, setSwitchingId] = useState('');
  const [error, setError] = useState('');

  const pick = async (id: string) => {
    if (id === currentUser.workspaceId || switchingId) return;
    setSwitchingId(id);
    setError('');
    try {
      await switchWorkspace(id);
      onDone();
      router.push('/home');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not switch workspace.');
    } finally {
      setSwitchingId('');
    }
  };

  return (
    <div className={styles.profileSection}>
      <div className={styles.profileSectionLabel}>Workspaces</div>
      {currentUser.workspaces.map((w) => {
        const isCurrent = w.id === currentUser.workspaceId;
        return (
          <button
            key={w.id}
            type="button"
            role="menuitemradio"
            aria-checked={isCurrent}
            className={`${styles.profileItem} ${isCurrent ? styles.profileItemActive : ''}`}
            onClick={() => pick(w.id)}
            disabled={!!switchingId}
          >
            <span className={styles.workspaceItemName}>{w.name}</span>
            {w.locked && <Lock size={13} aria-label="Locked" className={styles.workspaceItemLock} />}
            {switchingId === w.id ? (
              <span className={styles.workspaceItemMeta}>Switching…</span>
            ) : (
              isCurrent && <Check size={14} aria-hidden />
            )}
          </button>
        );
      })}
      <Link href="/new-workspace" role="menuitem" className={styles.profileItem} onClick={onDone}>
        <Plus size={15} /> New workspace
      </Link>
      {error && <div className={styles.workspaceSwitchError} role="alert">{error}</div>}
    </div>
  );
}
