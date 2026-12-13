'use client';

import { useCallback, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useDismiss } from '@/components/shell/useDismiss';
import t from './DataTable.module.css';

export interface RowMenuItem {
  label: string;
  icon: ReactNode;
  onSelect: () => void;
  tone?: 'danger' | 'success';
}

/** A "⋯" button that opens a short list of actions for one table row. */
export function RowMenu({ label, items }: { label: string; items: RowMenuItem[] }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useDismiss(ref, open, close);

  return (
    <div className={t.menuWrap} ref={ref}>
      <button
        type="button"
        className={t.iconButton}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        title={label}
        onClick={() => setOpen((v) => !v)}
      >
        <MoreHorizontal size={15} />
      </button>
      {open && (
        <div className={t.menu} role="menu">
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className={`${t.menuItem} ${item.tone === 'danger' ? t.menuDanger : item.tone === 'success' ? t.menuSuccess : ''}`}
              onClick={() => {
                close();
                item.onSelect();
              }}
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
