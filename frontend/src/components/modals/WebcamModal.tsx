'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { X, ArrowRight } from 'lucide-react';
import { useCamera } from '@/context/CameraContext';
import styles from '@/app/page.module.css';

const thumbUrlCache = new WeakMap<File, string>();
function thumbUrlFor(file: File): string {
  let url = thumbUrlCache.get(file);
  if (!url) {
    url = URL.createObjectURL(file);
    thumbUrlCache.set(file, url);
  }
  return url;
}

export function WebcamModal() {
  const { isWebcamModalOpen } = useCamera();
  // Mounting the inner part only while open resets its state each time it opens.
  return isWebcamModalOpen ? <WebcamModalInner /> : null;
}

function WebcamModalInner() {
  const {
    handleCloseWebcamModal,
    webcamVideoRef,
    webcamError,
    handleSnapWebcamFrame,
    handleFinishWebcam,
    webcamShots,
    removeWebcamShot,
  } = useCamera();

  const [cameraReady, setCameraReady] = useState(false);
  const [flashKey, setFlashKey] = useState(0); // bumping it replays the flash
  const shotCount = webcamShots.length;
  const canSnap = cameraReady && !webcamError;

  // One preview URL per photo, made once and reused. Not revoked: the photos are
  // passed on to the Scan page anyway, and it's a handful of images per session.
  const thumbUrls = useMemo(() => webcamShots.map(thumbUrlFor), [webcamShots]);

  const snap = () => {
    if (!canSnap) return;
    handleSnapWebcamFrame();
    setFlashKey((k) => k + 1);
  };

  // Space takes a photo, Escape closes.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && ['BUTTON', 'INPUT', 'TEXTAREA', 'A'].includes(target.tagName)) return;
      if (e.code === 'Space') {
        e.preventDefault();
        snap();
      } else if (e.key === 'Escape') {
        handleCloseWebcamModal();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  return (
    <div className={styles.webcamModalBackdrop}>
      <div className={styles.webcamModalContent} role="dialog" aria-modal="true" aria-label="Take photos">
        <div className={styles.webcamModalHeader}>
          <div>
            <div className={styles.webcamTitle}>Take photos</div>
            <div className={styles.webcamSubtitle}>One receipt per photo.</div>
          </div>
          <button
            type="button"
            className={styles.webcamModalClose}
            onClick={handleCloseWebcamModal}
            title="Close without scanning"
            aria-label="Close without scanning"
          >
            <X size={16} />
          </button>
        </div>

        <div className={styles.webcamModalViewfinder}>
          <video
            ref={webcamVideoRef}
            autoPlay
            playsInline
            muted
            className={styles.webcamModalVideo}
            onLoadedData={() => setCameraReady(true)}
          />
          <div className={styles.webcamCorners} aria-hidden="true">
            <span />
            <span />
            <span />
            <span />
          </div>
          {flashKey > 0 && <div key={flashKey} className={styles.webcamFlash} aria-hidden="true" />}
          {!cameraReady && !webcamError && <div className={styles.webcamStatus}>Starting camera…</div>}
          {webcamError && <div className={styles.webcamErrorBox}>{webcamError}</div>}
        </div>
        <p className={styles.webcamHint}>Hold the receipt flat inside the frame. Press Space to take a photo.</p>

        <div className={styles.webcamFooter}>
          <div className={styles.webcamThumbs}>
            {thumbUrls.map((url, i) => (
              <div key={url} className={styles.webcamThumb}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={url} alt={`Photo ${i + 1}`} />
                <button
                  type="button"
                  className={styles.webcamThumbRemove}
                  onClick={() => removeWebcamShot(i)}
                  title="Remove this photo"
                  aria-label={`Remove photo ${i + 1}`}
                >
                  <X size={11} />
                </button>
              </div>
            ))}
          </div>

          <button
            type="button"
            className={styles.webcamShutter}
            onClick={snap}
            disabled={!canSnap}
            title="Take photo (Space)"
            aria-label="Take photo"
          >
            <span />
          </button>

          <div className={styles.webcamFooterEnd}>
            {shotCount > 0 && (
              <button type="button" className={styles.webcamScanBtn} onClick={handleFinishWebcam}>
                Scan {shotCount} photo{shotCount > 1 ? 's' : ''} <ArrowRight size={15} />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default WebcamModal;
