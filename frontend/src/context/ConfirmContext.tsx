'use client';

import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AlertTriangle, CheckCheck } from 'lucide-react';
import styles from '@/styles/dashboard.module.css';

export interface ConfirmOptions {
  title: string;
  message?: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string;
  /** danger: deleting or removing (red). success: approving (green). Otherwise the brand colour. */
  tone?: 'danger' | 'success' | 'primary';
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Yes/no questions in Komnottra's own style, instead of the browser's confirm() box.
 *   const confirm = useConfirm();
 *   if (!(await confirm({ title: 'Delete this receipt?', tone: 'danger' }))) return;
 */
export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [request, setRequest] = useState<{ options: ConfirmOptions; resolve: (ok: boolean) => void } | null>(null);

  const confirm = useCallback<Confirm>(
    (options) =>
      new Promise<boolean>((resolve) => {
        setRequest((prev) => {
          prev?.resolve(false); // a newer question replaces an unanswered one
          return { options, resolve };
        });
      }),
    []
  );

  const answer = (ok: boolean) => {
    request?.resolve(ok);
    setRequest(null);
  };

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {request && <ConfirmDialog options={request.options} onAnswer={answer} />}
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm must be used inside ConfirmProvider');
  return confirm;
}

function ConfirmDialog({ options, onAnswer }: { options: ConfirmOptions; onAnswer: (ok: boolean) => void }) {
  const { title, message, confirmLabel = 'OK', cancelLabel = 'Cancel', tone = 'primary' } = options;
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const answerRef = useRef(onAnswer);
  useEffect(() => {
    answerRef.current = onAnswer;
  });

  useEffect(() => {
    // Dangerous actions start on Cancel, so Enter never deletes by accident.
    (tone === 'danger' ? cancelRef : confirmRef).current?.focus();
    // Escape answers "no" here and doesn't also close the pop-up underneath.
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        answerRef.current(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [tone]);

  const buttonClass = tone === 'danger' ? styles.btnDanger : tone === 'success' ? styles.btnSuccess : styles.btnPrimary;
  const Icon = tone === 'success' ? CheckCheck : AlertTriangle;

  return (
    <div className={styles.confirmOverlay} onClick={(e) => e.target === e.currentTarget && onAnswer(false)}>
      <div
        className={styles.confirmBox}
        role="alertdialog"
        aria-modal="true"
        aria-labelledby="confirm-title"
        aria-describedby={message ? 'confirm-message' : undefined}
      >
        <div className={`${styles.confirmIcon} ${tone === 'danger' ? styles.confirmIconDanger : tone === 'success' ? styles.confirmIconSuccess : ''}`}>
          <Icon size={20} aria-hidden />
        </div>
        <h2 id="confirm-title" className={styles.confirmTitle}>
          {title}
        </h2>
        {message && (
          <div id="confirm-message" className={styles.confirmMessage}>
            {message}
          </div>
        )}
        <div className={styles.confirmActions}>
          <button ref={cancelRef} type="button" className={styles.btnSecondary} onClick={() => onAnswer(false)}>
            {cancelLabel}
          </button>
          <button ref={confirmRef} type="button" className={buttonClass} onClick={() => onAnswer(true)}>
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
