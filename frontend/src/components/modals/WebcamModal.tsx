'use client';

import React from 'react';
import { Camera, X, CheckCircle2, Check } from 'lucide-react';
import { useWorkspace } from '@/context/WorkspaceContext';
import styles from '@/app/page.module.css';

export function WebcamModal() {
  const {
    isWebcamModalOpen,
    handleCloseWebcamModal,
    webcamVideoRef,
    lastSnappedNotice,
    webcamError,
    handleSnapWebcamFrame,
    handleFinishWebcam,
    webcamShotCount,
  } = useWorkspace();

  if (!isWebcamModalOpen) return null;

  return (
    <div className={styles.webcamModalBackdrop}>
      <div className={styles.webcamModalContent}>
        <div className={styles.webcamModalHeader}>
          <div className={styles.webcamModalTitle}>
            <div style={{ width: 36, height: 36, borderRadius: '10px', background: '#FAF1EB', border: '1px solid #EFE8DE', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <Camera size={19} color="#7A222B" />
            </div>
            <div>
              <div style={{ fontSize: '16px', fontWeight: 800, color: '#1F1916', lineHeight: 1.2 }}>Laptop Webcam Snapshot</div>
              <div style={{ fontSize: '12px', fontWeight: 500, color: '#8C8075', marginTop: '2px' }}>Snap each receipt, then press Scan.</div>
            </div>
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
          <video ref={webcamVideoRef} autoPlay playsInline muted className={styles.webcamModalVideo} />
          <div className={styles.webcamGuideBox}>
            <div className={styles.webcamGuideLabel}>
              <Camera size={13} /> Hold receipt inside guide and hold still
            </div>
          </div>
          {lastSnappedNotice && (
            <div className={styles.webcamSnappedNotice}>
              <CheckCircle2 size={15} /> {lastSnappedNotice}
            </div>
          )}
          {webcamError && (
            <div style={{ position: 'absolute', background: 'rgba(220, 38, 38, 0.9)', color: '#FFF', padding: '12px 18px', borderRadius: '12px', fontSize: '13px', fontWeight: 600, maxWidth: '80%', textAlign: 'center' }}>
              {webcamError}
            </div>
          )}
        </div>

        <div className={styles.webcamModalFooter}>
          <button
            type="button"
            className={styles.btnWebcamSnap}
            onClick={handleSnapWebcamFrame}
            disabled={!!webcamError}
          >
            <Camera size={18} /> Snap Photo (#{webcamShotCount + 1})
          </button>
          <button
            type="button"
            className={styles.btnWebcamDone}
            onClick={handleFinishWebcam}
            disabled={webcamShotCount === 0}
          >
            <Check size={16} />{' '}
            {webcamShotCount === 0
              ? 'Scan'
              : `Scan ${webcamShotCount} photo${webcamShotCount > 1 ? 's' : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}

export default WebcamModal;

