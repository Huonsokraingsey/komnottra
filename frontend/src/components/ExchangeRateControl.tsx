'use client';

import { useState } from 'react';
import { Landmark, PencilLine } from 'lucide-react';
import { useUpdateWorkspace, useWorkspaceInfo } from '@/hooks/useWorkspaceSettings';
import styles from './ExchangeRateControl.module.css';

const MIN_RATE = 1000;
const MAX_RATE = 10000;

const riel = (n: number) => `${n.toLocaleString()} ៛`;
const day = (iso: string) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

interface Props {
  /** Owners of an unlocked workspace; everyone else sees the rate but can't change it. */
  canEdit: boolean;
  onNotice: (message: string, tone?: 'success' | 'error') => void;
}

/**
 * The workspace's USD->KHR rate: "NBC live" follows the National Bank of Cambodia's official
 * rate (kept up to date by the backend), "My own rate" is whatever the owner types. Typing a
 * rate switches to your own. Saved straight away.
 */
export default function ExchangeRateControl({ canEdit, onNotice }: Props) {
  const { workspaceSettings, exchangeRate } = useWorkspaceInfo();
  const updateWorkspace = useUpdateWorkspace();
  const nbc = workspaceSettings.nbcRate ?? null;
  const isLive = workspaceSettings.rateMode !== 'MANUAL';

  // What's being typed. It belongs to the rate it was typed over, so when the saved rate
  // changes (a new NBC rate, a save) the box shows the new one.
  const [typing, setTyping] = useState<{ over: number; value: string } | null>(null);
  const value = typing && typing.over === exchangeRate ? typing.value : String(exchangeRate);

  const lockedTitle = canEdit ? undefined : 'Only workspace owners can change this';
  const save = (changes: Parameters<typeof updateWorkspace.mutate>[0], done: string) =>
    updateWorkspace.mutate(changes, {
      onSuccess: () => onNotice(done),
      onError: (err) => onNotice(err.message, 'error'),
    });

  const chooseNbc = () => {
    if (!canEdit || isLive) return;
    if (!nbc) {
      onNotice("The NBC rate can't be loaded right now. Try again in a few minutes.", 'error');
      return;
    }
    save({ rateMode: 'NBC_AUTO', exchangeRate: nbc.rate }, `Now using the NBC rate: 1$ = ${riel(nbc.rate)}.`);
  };

  const chooseOwn = () => {
    if (!canEdit || !isLive) return;
    save({ rateMode: 'MANUAL' }, 'Now using your own rate. Type the rate you want.');
  };

  const commit = () => {
    setTyping(null);
    const rate = parseFloat(value);
    if (!Number.isFinite(rate) || rate === exchangeRate) return;
    if (rate < MIN_RATE || rate > MAX_RATE) {
      onNotice('The exchange rate must be between 1,000 and 10,000 riel per dollar.', 'error');
      return;
    }
    save({ rateMode: 'MANUAL', exchangeRate: rate }, `Your own rate saved: 1$ = ${riel(rate)}.`);
  };

  let caption: string;
  if (isLive) {
    caption = nbc
      ? `NBC official rate for ${day(nbc.date)}. Updates automatically.`
      : `Waiting for the NBC rate; ${riel(exchangeRate)} is used until it loads.`;
  } else {
    caption = nbc ? `Your own rate. NBC's rate for ${day(nbc.date)}: ${riel(nbc.rate)}.` : 'Your own rate.';
  }

  return (
    <div className={styles.control}>
      <div className={styles.row}>
        <div className={styles.modes} role="group" aria-label="Where the exchange rate comes from">
          <button
            type="button"
            className={`${styles.mode} ${isLive ? styles.modeActive : ''}`}
            aria-pressed={isLive}
            onClick={chooseNbc}
            disabled={!canEdit}
            title={lockedTitle ?? "Follow the National Bank of Cambodia's official rate"}
          >
            <Landmark size={13} aria-hidden /> NBC live
          </button>
          <button
            type="button"
            className={`${styles.mode} ${!isLive ? styles.modeActive : ''}`}
            aria-pressed={!isLive}
            onClick={chooseOwn}
            disabled={!canEdit}
            title={lockedTitle ?? 'Use a rate you choose'}
          >
            <PencilLine size={13} aria-hidden /> My own rate
          </button>
        </div>

        <label className={`${styles.rateBox} ${isLive ? styles.rateBoxLive : ''}`}>
          <span className={styles.rateLabel}>1$ =</span>
          <input
            type="number"
            inputMode="decimal"
            aria-label="Exchange rate in riel per US dollar"
            className={styles.rateInput}
            value={value}
            readOnly={isLive}
            disabled={!canEdit}
            title={lockedTitle ?? (isLive ? 'Choose "My own rate" to type a rate' : undefined)}
            onChange={(e) => setTyping({ over: exchangeRate, value: e.target.value })}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
              if (e.key === 'Escape') {
                setTyping(null);
                (e.target as HTMLInputElement).blur();
              }
            }}
          />
          <span className={styles.rateLabel}>៛</span>
        </label>
      </div>
      <p className={styles.caption}>{caption}</p>
    </div>
  );
}
