'use client';

import React, { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { useConfirm } from '@/context/ConfirmContext';

/**
 * Taking photos: the hidden file/camera inputs, and the desktop webcam pop-up.
 * The pop-up lives in the layout, but its photos are scanned on the Scan page,
 * so the snapped photos are handed over through webcamHandoff.
 */
interface CameraContextType {
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  mobileCameraInputRef: React.RefObject<HTMLInputElement | null>;
  isMobileDevice: boolean;
  /** Phone: opens the phone camera. Computer: opens the webcam pop-up. */
  handleTriggerCamera: () => void;

  isWebcamModalOpen: boolean;
  webcamVideoRef: React.RefObject<HTMLVideoElement | null>;
  webcamError: string;
  /** Photos taken so far in this webcam session (shown as thumbnails). */
  webcamShots: File[];
  removeWebcamShot: (index: number) => void;
  handleSnapWebcamFrame: () => void;
  /** Close without scanning (asks first if photos would be lost). */
  handleCloseWebcamModal: () => void;
  /** Close and send the photos to the Scan page. */
  handleFinishWebcam: () => void;
  webcamHandoff: File[];
  clearWebcamHandoff: () => void;
}

const CameraContext = createContext<CameraContextType | undefined>(undefined);

export function CameraProvider({ children }: { children: ReactNode }) {
  const confirm = useConfirm();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const webcamVideoRef = useRef<HTMLVideoElement | null>(null);

  const [isMobileDevice, setIsMobileDevice] = useState<boolean>(false);
  const [isWebcamModalOpen, setIsWebcamModalOpen] = useState<boolean>(false);
  const [webcamStream, setWebcamStream] = useState<MediaStream | null>(null);
  const [webcamError, setWebcamError] = useState<string>('');
  const [webcamShots, setWebcamShots] = useState<File[]>([]);
  const [webcamHandoff, setWebcamHandoff] = useState<File[]>([]);

  useEffect(() => {
    setIsMobileDevice(/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent));
  }, []);

  const startWebcamStream = async () => {
    setWebcamError('');
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setWebcamError('Webcam not supported or blocked in this browser.');
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1920, min: 1280 }, height: { ideal: 1080, min: 720 } },
      });
      setWebcamStream(stream);
      if (webcamVideoRef.current) {
        webcamVideoRef.current.srcObject = stream;
        webcamVideoRef.current.play();
      }
    } catch (err: any) {
      console.error('Webcam start error:', err);
      setWebcamError(err.message || 'Camera access denied or webcam in use by another app.');
    }
  };

  const stopWebcamStream = () => {
    if (webcamStream) {
      webcamStream.getTracks().forEach((track) => track.stop());
      setWebcamStream(null);
    }
    if (webcamVideoRef.current) webcamVideoRef.current.srcObject = null;
  };

  const handleTriggerCamera = () => {
    if (isMobileDevice) {
      mobileCameraInputRef.current?.click();
    } else {
      setIsWebcamModalOpen(true);
      startWebcamStream();
    }
  };

  const handleCloseWebcamModal = async () => {
    const n = webcamShots.length;
    if (
      n > 0 &&
      !(await confirm({
        title: `Discard ${n} photo${n > 1 ? 's' : ''}?`,
        message: "They haven't been scanned yet, so nothing is counted.",
        confirmLabel: 'Discard',
        cancelLabel: 'Keep taking photos',
        tone: 'danger',
      }))
    ) {
      return;
    }
    stopWebcamStream();
    setWebcamShots([]);
    setIsWebcamModalOpen(false);
  };

  const handleFinishWebcam = () => {
    stopWebcamStream();
    setIsWebcamModalOpen(false);
    if (webcamShots.length > 0) {
      setWebcamHandoff(webcamShots);
      setWebcamShots([]);
    }
  };

  const handleSnapWebcamFrame = () => {
    const video = webcamVideoRef.current;
    if (!video) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `receipt-snap-${Date.now()}.jpg`, { type: 'image/jpeg' });
        setWebcamShots((prev) => [...prev, file]);
      },
      'image/jpeg',
      0.82
    );
  };

  return (
    <CameraContext.Provider
      value={{
        fileInputRef,
        mobileCameraInputRef,
        isMobileDevice,
        handleTriggerCamera,
        isWebcamModalOpen,
        webcamVideoRef,
        webcamError,
        webcamShots,
        removeWebcamShot: (index: number) => setWebcamShots((prev) => prev.filter((_, i) => i !== index)),
        handleSnapWebcamFrame,
        handleCloseWebcamModal,
        handleFinishWebcam,
        webcamHandoff,
        clearWebcamHandoff: () => setWebcamHandoff([]),
      }}
    >
      {children}
    </CameraContext.Provider>
  );
}

export function useCamera() {
  const context = useContext(CameraContext);
  if (!context) throw new Error('useCamera must be used inside CameraProvider');
  return context;
}
