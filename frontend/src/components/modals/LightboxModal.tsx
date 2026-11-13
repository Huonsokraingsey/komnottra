'use client';

import React from 'react';
import { X, ZoomIn, ZoomOut } from 'lucide-react';
import { useUI } from '@/context/UIContext';
import styles from '@/app/page.module.css';

export function LightboxModal() {
  const { fullscreenPhotoUrl, setFullscreenPhotoUrl, isLightboxZoomed, setIsLightboxZoomed } = useUI();

  if (!fullscreenPhotoUrl) return null;

  return (
    <div className={styles.lightboxBackdrop} onClick={() => setFullscreenPhotoUrl(null)}>
      <div className={styles.lightboxHeader}>
        <button
          type="button"
          className={styles.lightboxCloseBtn}
          onClick={() => setFullscreenPhotoUrl(null)}
          title="Close Full Screen"
          aria-label="Close Full Screen"
        >
          <X size={20} />
        </button>
      </div>
      <div className={styles.lightboxImageContainer} onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={fullscreenPhotoUrl}
          alt="Receipt full size"
          className={`${styles.lightboxImage} ${isLightboxZoomed ? styles.lightboxImageZoomed : ''}`}
          onClick={() => setIsLightboxZoomed(!isLightboxZoomed)}
          title={isLightboxZoomed ? 'Tap to zoom out' : 'Tap to zoom in'}
        />
      </div>
      <div
        style={{
          color: 'var(--surface-muted)',
          fontSize: '12px',
          marginTop: '12px',
          textAlign: 'center',
          userSelect: 'none',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          gap: '6px',
        }}
      >
        {isLightboxZoomed ? (
          <>
            <ZoomOut size={14} />
            <span>Tap photo to zoom out</span>
          </>
        ) : (
          <>
            <ZoomIn size={14} />
            <span>Tap photo to zoom in · Tap outside or close button</span>
          </>
        )}
      </div>
    </div>
  );
}

export default LightboxModal;

