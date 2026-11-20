'use client';

import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import styles from '@/styles/dashboard.module.css';

const ZOOM = 2.5;

/**
 * Receipt photo that fills its panel. Click to zoom in on the spot you clicked;
 * while zoomed, moving the mouse pans around the receipt. Click again to zoom out.
 * `actions` (Rotate, Open Full Size, ...) float over the top of the photo and are
 * hidden while zoomed, so the zoomed photo uses the whole panel.
 * A receipt with several pages passes `pages`: the bar then shows ‹ Page 1 of 2 › to flip
 * between them (the caller passes the current page's `src`).
 */
export function ReceiptPhotoViewer({
  src,
  alt,
  rotation = 0,
  actions,
  pages,
}: {
  src: string;
  alt: string;
  rotation?: number;
  actions?: React.ReactNode;
  pages?: { index: number; count: number; onChange: (index: number) => void };
}) {
  const many = !!pages && pages.count > 1;
  const [zoomed, setZoomed] = useState(false);
  const [origin, setOrigin] = useState('50% 50%');
  // Zoom out whenever the photo or its rotation changes (adjusting state during render).
  const [viewKey, setViewKey] = useState(`${src}|${rotation}`);
  if (viewKey !== `${src}|${rotation}`) {
    setViewKey(`${src}|${rotation}`);
    setZoomed(false);
  }

  // Click position as a percentage of the frame, used as the zoom centre.
  const pointAt = (e: React.MouseEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - box.left) / box.width) * 100;
    const y = ((e.clientY - box.top) / box.height) * 100;
    return `${Math.min(100, Math.max(0, x))}% ${Math.min(100, Math.max(0, y))}%`;
  };

  return (
    <div
      className={styles.photoViewer}
      style={{ cursor: zoomed ? 'zoom-out' : 'zoom-in' }}
      onClick={(e) => {
        setOrigin(pointAt(e));
        setZoomed((z) => !z);
      }}
      onMouseMove={(e) => {
        if (zoomed) setOrigin(pointAt(e));
      }}
      title={zoomed ? 'Click to zoom out' : 'Click to zoom in'}
    >
      {/* Zoom is on this wrapper and rotation on the image, so the click point stays correct when rotated. */}
      <div
        className={styles.photoViewerZoom}
        style={{
          transform: zoomed ? `scale(${ZOOM})` : 'none',
          transformOrigin: origin,
        }}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={src}
          alt={alt}
          className={`${styles.photoViewerImg} ${rotation % 180 === 90 ? styles.photoViewerImgTurned : ''}`}
          style={{ transform: `rotate(${rotation}deg)` }}
          draggable={false}
          onError={(e) => {
            const target = e.currentTarget;
            if (target.src.includes('/uploads/') && !target.src.includes('/api/uploads/')) {
              target.src = target.src.replace('/uploads/', '/api/uploads/');
            }
          }}
        />
      </div>

      {!zoomed && (
        <div className={styles.photoViewerBar}>
          {many ? (
            // Clicks on the page buttons must not toggle the zoom.
            <div className={styles.photoPager} onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className={styles.photoAction}
                onClick={() => pages.onChange(pages.index - 1)}
                disabled={pages.index === 0}
                aria-label="Previous page"
              >
                <ChevronLeft size={12} />
              </button>
              <span className={styles.photoPagerLabel} aria-live="polite">
                Page {pages.index + 1} of {pages.count}
              </span>
              <button
                type="button"
                className={styles.photoAction}
                onClick={() => pages.onChange(pages.index + 1)}
                disabled={pages.index === pages.count - 1}
                aria-label="Next page"
              >
                <ChevronRight size={12} />
              </button>
            </div>
          ) : (
            <span className={styles.photoViewerLabel}>Receipt Document</span>
          )}
          {actions && (
            // Clicks on the buttons must not toggle the zoom.
            <div className={styles.photoViewerActions} onClick={(e) => e.stopPropagation()} title="">
              {actions}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
