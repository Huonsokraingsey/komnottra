'use client';

import { useMemo } from 'react';
import { encode } from 'uqr';

/** A QR code drawn as one SVG path (error correction H, as KHQR asks for). */
export function QrCode({ value, label, className }: { value: string; label: string; className?: string }) {
  const { size, path } = useMemo(() => {
    const { data } = encode(value, { ecc: 'H', border: 2 });
    let d = '';
    data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (dark) d += `M${x} ${y}h1v1h-1z`;
      })
    );
    return { size: data.length, path: d };
  }, [value]);

  return (
    <svg
      className={className}
      viewBox={`0 0 ${size} ${size}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={path} fill="#000000" />
    </svg>
  );
}

/**
 * The QR as a PNG card (KHQR header, QR, amount, what it's for), to save and open from a
 * bank app's "scan from photo" when paying on the same phone.
 */
export async function qrCardPng(value: string, amount: string, caption: string): Promise<Blob> {
  const { data } = encode(value, { ecc: 'H', border: 2 });
  const cell = Math.max(4, Math.floor(480 / data.length));
  const qrSize = cell * data.length;
  const width = qrSize + 80;
  const head = 64;
  const height = head + 40 + qrSize + 130;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Could not draw the QR code.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#7A222B';
  ctx.fillRect(0, 0, width, head);
  ctx.fillStyle = '#ffffff';
  ctx.font = 'bold 28px Arial, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('KHQR', width / 2, head / 2);

  ctx.fillStyle = '#000000';
  const top = head + 40;
  data.forEach((row, y) =>
    row.forEach((dark, x) => {
      if (dark) ctx.fillRect(40 + x * cell, top + y * cell, cell, cell);
    })
  );

  ctx.fillStyle = '#1F1916';
  ctx.font = 'bold 40px Arial, sans-serif';
  ctx.fillText(amount, width / 2, top + qrSize + 50);
  ctx.fillStyle = '#6B5E55';
  ctx.font = '22px Arial, sans-serif';
  ctx.fillText(caption, width / 2, top + qrSize + 100);

  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not save the QR code.'))), 'image/png')
  );
}

export default QrCode;
