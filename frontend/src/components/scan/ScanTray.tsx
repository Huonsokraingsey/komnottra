'use client';

import React, { useState } from 'react';
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { ArrowLeft, ArrowRight, Check, Layers, Scissors, Sparkles, X } from 'lucide-react';
import { MAX_PAGES, useTrayActions } from '@/hooks/useTray';
import { ReceiptPhotoViewer } from '@/components/ReceiptPhotoViewer';
import type { TrayStack } from '@/types';
import styles from '@/styles/dashboard.module.css';
import tray from '@/styles/tray.module.css';

const pagesLabel = (n: number) => (n === 1 ? '1 photo' : `${n} pages`);

/** Falls back to the /api route when a photo link is opened without the app's rewrite. */
function onImgError(e: React.SyntheticEvent<HTMLImageElement>) {
  const target = e.currentTarget;
  if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
    target.src = target.src.replace('/uploads/', '/api/uploads/');
  }
}

/**
 * Photos uploaded but not read yet. Put the pages of one receipt together by dragging a
 * photo onto another (long-press on phones), or by selecting them and pressing Combine.
 * Read sends each stack to be read as one receipt.
 */
export function ScanTray({
  stacks,
  busy,
  onRead,
  onProblem,
}: {
  stacks: TrayStack[];
  busy: boolean;
  onRead: (stackIds: string[]) => void;
  onProblem: (message: string) => void;
}) {
  const actions = useTrayActions();
  const [selected, setSelected] = useState<string[]>([]);
  const [openId, setOpenId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);

  // Mouse: a small move starts a drag, so a click still selects. Touch: hold to drag, so the page still scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } })
  );

  const byId = new Map(stacks.map((s) => [s.id, s]));
  const chosen = selected.filter((id) => byId.has(id)); // photos read or removed meanwhile drop out
  const chosenPages = chosen.reduce((n, id) => n + (byId.get(id)?.photos.length ?? 0), 0);
  const photoCount = stacks.reduce((n, s) => n + s.photos.length, 0);
  const open = openId ? byId.get(openId) ?? null : null;

  const toggle = (id: string) =>
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev.filter((x) => byId.has(x)), id]));

  const combine = (ids: string[]) => {
    const pages = ids.reduce((n, id) => n + (byId.get(id)?.photos.length ?? 0), 0);
    if (pages > MAX_PAGES) {
      onProblem(`A receipt can have at most ${MAX_PAGES} pages.`);
      return;
    }
    onProblem('');
    actions.combine.mutate(ids, { onError: (err) => onProblem(err.message) });
    setSelected([]);
  };

  const onDragStart = (e: DragStartEvent) => setDraggingId(String(e.active.id));
  const onDragEnd = (e: DragEndEvent) => {
    setDraggingId(null);
    const from = String(e.active.id);
    const onto = e.over ? String(e.over.id) : null;
    if (onto && onto !== from) combine([onto, from]); // dropped onto a photo: it becomes its next page
  };

  const read = (ids: string[]) => {
    setSelected([]);
    onRead(ids);
  };

  const dragging = draggingId ? byId.get(draggingId) : undefined;

  return (
    <section className={tray.section} aria-labelledby="tray-title">
      <div className={tray.head}>
        <div>
          <h2 id="tray-title" className={styles.sectionTitle}>
            Photos to read ({stacks.length})
          </h2>
          <p className={tray.hint}>
            {stacks.length === 1 && photoCount === 1
              ? 'Press Read when you’re ready. A receipt with several pages? Upload the other pages too, then put them together.'
              : `Is one receipt more than one photo? Drag a photo onto another (hold it on a phone), or select them and press Combine. Up to ${MAX_PAGES} pages. Every photo counts as one receipt.`}
          </p>
        </div>
        <div className={tray.toolbar}>
          {chosen.length >= 2 && (
            <button
              type="button"
              className={styles.btnSecondary}
              onClick={() => combine(chosen)}
              disabled={busy || chosenPages > MAX_PAGES}
              title={chosenPages > MAX_PAGES ? `A receipt can have at most ${MAX_PAGES} pages` : undefined}
            >
              <Layers size={15} /> Combine ({chosenPages} pages)
            </button>
          )}
          {chosen.length > 0 && (
            <button type="button" className={styles.btnGhost} onClick={() => setSelected([])} disabled={busy}>
              Clear selection
            </button>
          )}
          <button
            type="button"
            className={styles.btnPrimary}
            onClick={() => read(chosen.length > 0 ? chosen : stacks.map((s) => s.id))}
            disabled={busy || stacks.length === 0}
          >
            <Sparkles size={15} />
            {chosen.length > 0
              ? `Read ${chosen.length} selected`
              : stacks.length === 1
                ? 'Read'
                : `Read all ${stacks.length}`}
          </button>
        </div>
      </div>

      <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setDraggingId(null)}>
        <div className={tray.grid}>
          {stacks.map((stack) => (
            <TrayTile
              key={stack.id}
              stack={stack}
              selected={chosen.includes(stack.id)}
              disabled={busy}
              draggingFrom={dragging}
              onToggle={() => toggle(stack.id)}
              onOpen={() => setOpenId(stack.id)}
              onRemove={() => actions.remove.mutate(stack.photos[0].id, { onError: (err) => onProblem(err.message) })}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {dragging ? (
            <div className={`${tray.tile} ${tray.overlay}`}>
              <div className={`${tray.thumb} ${dragging.photos.length > 1 ? tray.thumbStacked : ''}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={dragging.photos[0].url} alt="" draggable={false} onError={onImgError} />
              </div>
            </div>
          ) : null}
        </DragOverlay>
      </DndContext>

      {open && (
        <StackDialog
          stack={open}
          busy={busy}
          onClose={() => setOpenId(null)}
          onRead={() => {
            setOpenId(null);
            read([open.id]);
          }}
          onProblem={onProblem}
        />
      )}
    </section>
  );
}

function TrayTile({
  stack,
  selected,
  disabled,
  draggingFrom,
  onToggle,
  onOpen,
  onRemove,
}: {
  stack: TrayStack;
  selected: boolean;
  disabled: boolean;
  draggingFrom?: TrayStack;
  onToggle: () => void;
  onOpen: () => void;
  onRemove: () => void;
}) {
  const { setNodeRef: dragRef, listeners, attributes, isDragging } = useDraggable({ id: stack.id, disabled });
  const { setNodeRef: dropRef, isOver } = useDroppable({ id: stack.id, disabled });
  const pages = stack.photos.length;
  const isTarget = isOver && !!draggingFrom && draggingFrom.id !== stack.id;
  const fits = isTarget && pages + (draggingFrom?.photos.length ?? 0) <= MAX_PAGES;

  return (
    <div
      ref={dropRef}
      className={[
        tray.tile,
        selected ? tray.tileSelected : '',
        isDragging ? tray.tileDragging : '',
        isTarget ? (fits ? tray.tileDropOk : tray.tileDropFull) : '',
      ].join(' ')}
    >
      <div
        ref={dragRef}
        {...listeners}
        {...attributes}
        role="button"
        tabIndex={0}
        aria-pressed={selected}
        aria-label={`${pagesLabel(pages)}${selected ? ', selected' : ''}. Press to select.`}
        className={`${tray.thumb} ${pages > 1 ? tray.thumbStacked : ''}`}
        onClick={() => !disabled && onToggle()}
        onKeyDown={(e) => {
          if ((e.key === 'Enter' || e.key === ' ') && !disabled) {
            e.preventDefault();
            onToggle();
          }
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={stack.photos[0].url} alt="" draggable={false} onError={onImgError} />
        <span className={`${tray.check} ${selected ? tray.checkOn : ''}`} aria-hidden="true">
          {selected && <Check size={14} strokeWidth={3} />}
        </span>
        {pages > 1 && <span className={tray.pagesBadge}>{pages} pages</span>}
        {isTarget && (
          <span className={tray.dropHint}>
            {fits ? `Add as page ${pages + 1}` : `Max ${MAX_PAGES} pages`}
          </span>
        )}
      </div>
      {pages === 1 && (
        <button
          type="button"
          className={tray.remove}
          onClick={onRemove}
          disabled={disabled}
          title="Remove this photo"
          aria-label="Remove this photo"
        >
          <X size={14} />
        </button>
      )}
      <button type="button" className={tray.openBtn} onClick={onOpen} disabled={disabled}>
        {pages > 1 ? 'Open pages' : 'View'}
      </button>
    </div>
  );
}

/** One stack, bigger: flip through its pages, change their order, take one out, or remove one. */
function StackDialog({
  stack,
  busy,
  onClose,
  onRead,
  onProblem,
}: {
  stack: TrayStack;
  busy: boolean;
  onClose: () => void;
  onRead: () => void;
  onProblem: (message: string) => void;
}) {
  const actions = useTrayActions();
  const [index, setIndex] = useState(0);
  const pages = stack.photos;
  const current = Math.min(index, pages.length - 1);
  const fail = (err: Error) => onProblem(err.message);

  const move = (from: number, to: number) => {
    const ids = pages.map((p) => p.id);
    [ids[from], ids[to]] = [ids[to], ids[from]];
    actions.reorder.mutate({ stackId: stack.id, photoIds: ids }, { onError: fail });
    setIndex(to);
  };

  return (
    <div className={styles.modalOverlay} onClick={onClose}>
      <div
        className={`${styles.modalContainer} ${tray.dialog}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={pages.length > 1 ? `Receipt with ${pages.length} pages` : 'Photo'}
      >
        <div className={styles.modalHeader}>
          <div className={styles.modalTitleBlock}>
            <div className={styles.modalTitle}>{pages.length > 1 ? `One receipt, ${pages.length} pages` : 'Photo'}</div>
            <div className={styles.modalMeta}>Not read yet · only you can see it</div>
          </div>
          <button className={`${styles.btnGhost} ${styles.btnIcon}`} type="button" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className={tray.dialogBody}>
          <div className={tray.dialogViewer}>
            <ReceiptPhotoViewer
              src={pages[current].url}
              alt={`Page ${current + 1}`}
              pages={{ index: current, count: pages.length, onChange: setIndex }}
            />
          </div>

          <ol className={tray.pageList}>
            {pages.map((p, i) => (
              <li key={p.id} className={`${tray.pageRow} ${i === current ? tray.pageRowOn : ''}`}>
                <button type="button" className={tray.pageThumb} onClick={() => setIndex(i)} aria-label={`Show page ${i + 1}`}>
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={p.url} alt="" draggable={false} onError={onImgError} />
                </button>
                <span className={tray.pageName}>{pages.length > 1 ? `Page ${i + 1}` : 'Photo'}</span>
                <div className={tray.pageActions}>
                  {pages.length > 1 && (
                    <>
                      <button
                        type="button"
                        className={styles.photoAction}
                        onClick={() => move(i, i - 1)}
                        disabled={busy || i === 0}
                        aria-label={`Move page ${i + 1} earlier`}
                        title="Move earlier"
                      >
                        <ArrowLeft size={12} />
                      </button>
                      <button
                        type="button"
                        className={styles.photoAction}
                        onClick={() => move(i, i + 1)}
                        disabled={busy || i === pages.length - 1}
                        aria-label={`Move page ${i + 1} later`}
                        title="Move later"
                      >
                        <ArrowRight size={12} />
                      </button>
                      <button
                        type="button"
                        className={styles.photoAction}
                        onClick={() => actions.split.mutate(p.id, { onError: fail })}
                        disabled={busy}
                        title="Take this page out: it goes back to the tray on its own"
                      >
                        <Scissors size={12} /> Take out
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className={`${styles.photoAction} ${tray.danger}`}
                    onClick={() => {
                      if (pages.length === 1) onClose();
                      actions.remove.mutate(p.id, { onError: fail });
                    }}
                    disabled={busy}
                    title="Delete this photo"
                  >
                    <X size={12} /> Remove
                  </button>
                </div>
              </li>
            ))}
          </ol>
        </div>

        <div className={styles.modalFooter}>
          <span className={tray.footNote}>
            {pages.length > 1 ? `Counts as ${pages.length} receipts when read.` : 'Counts as 1 receipt when read.'}
          </span>
          <div className={styles.modalFooterGroup}>
            <button className={styles.btnSecondary} type="button" onClick={onClose}>
              Done
            </button>
            <button className={styles.btnPrimary} type="button" onClick={onRead} disabled={busy}>
              <Sparkles size={15} /> Read this receipt
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
