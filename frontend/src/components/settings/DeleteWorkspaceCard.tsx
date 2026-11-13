'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Trash2 } from 'lucide-react';
import { useDeleteWorkspace } from '@/hooks/useWorkspaces';
import styles from '@/styles/dashboard.module.css';

/**
 * Deletes the current workspace with all its receipts and photos. Only the person whose
 * plan it uses sees this, and they type the name to confirm. Deleting frees a workspace
 * slot on their plan, so a locked workspace can become active again.
 */
export function DeleteWorkspaceCard({ workspaceName }: { workspaceName: string }) {
  const router = useRouter();
  const remove = useDeleteWorkspace();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');

  const confirmed = typed.trim() === workspaceName.trim();

  return (
    <section className={`${styles.sectionCard} ${styles.dangerCard}`}>
      <div className={styles.sectionHead}>
        <div className={styles.sectionHeadMain}>
          <div className={`${styles.sectionIcon} ${styles.dangerIcon}`}>
            <Trash2 size={18} />
          </div>
          <div>
            <h2 className={styles.sectionTitle}>Delete workspace</h2>
            <div className={styles.sectionDesc}>
              Permanently deletes {workspaceName}, its receipts and photos, and removes everyone from it. Export
              anything you need first. This can&apos;t be undone.
            </div>
          </div>
        </div>
      </div>

      {!open ? (
        <button type="button" className={styles.btnDanger} onClick={() => setOpen(true)}>
          <Trash2 size={14} /> Delete this workspace
        </button>
      ) : (
        <form
          className={styles.dangerConfirm}
          onSubmit={(e) => {
            e.preventDefault();
            if (!confirmed) return;
            remove.mutate(typed, { onSuccess: () => router.push('/home') });
          }}
        >
          <label htmlFor="delete-workspace-name" className={styles.formLabel}>
            Type <b>{workspaceName}</b> to confirm
          </label>
          <input
            id="delete-workspace-name"
            className={styles.formInput}
            value={typed}
            onChange={(e) => setTyped(e.target.value)}
            autoComplete="off"
            autoFocus
          />
          {remove.error && (
            <div className={styles.dangerError} role="alert">
              {remove.error.message}
            </div>
          )}
          <div className={styles.dangerActions}>
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => {
                setOpen(false);
                setTyped('');
                remove.reset();
              }}
              disabled={remove.isPending}
            >
              Cancel
            </button>
            <button type="submit" className={styles.btnDanger} disabled={!confirmed || remove.isPending}>
              {remove.isPending ? 'Deleting…' : 'Delete forever'}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

export default DeleteWorkspaceCard;
