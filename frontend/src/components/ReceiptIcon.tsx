import React from 'react';

interface ReceiptIconProps {
  size?: number;
  strokeWidth?: number;
  color?: string;
  onDark?: boolean;
  variant?: 'default' | 'onDark' | 'allWhite';
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Komnottra Official Logo Icon (Scan to Data)
 * Viewfinder frame brackets, receipt slip, gold laser scan line,
 * and digital data bars.
 * 
 * Supports onDark / red / blood background modes.
 */
export function ReceiptIcon({
  size = 24,
  onDark = false,
  variant,
  className,
  style,
}: ReceiptIconProps) {
  const isDark = onDark || variant === 'onDark';
  const isWhite = variant === 'allWhite';

  // Dynamic colors based on background
  const frameColor = isWhite ? 'var(--surface)' : isDark ? 'var(--gold)' : 'var(--brand)';
  const receiptBodyColor = isDark || isWhite ? 'var(--surface)' : 'var(--brand)';
  const receiptTextColor = isDark || isWhite ? 'var(--border-input)' : 'var(--danger-border)';
  const laserColor = 'var(--gold)';
  const dataBarColor = isDark || isWhite ? 'var(--brand)' : 'var(--surface)';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 200 200"
      className={className}
      style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0, ...style }}
    >
      {/* Viewfinder Frame Corners */}
      <g fill="none" stroke={frameColor} strokeWidth="12" strokeLinecap="round" strokeLinejoin="round">
        <path d="M 38 60 L 38 44 A 8 8 0 0 1 46 36 L 62 36" />
        <path d="M 138 36 L 154 36 A 8 8 0 0 1 162 44 L 162 60" />
        <path d="M 38 140 L 38 156 A 8 8 0 0 0 46 164 L 62 164" />
        <path d="M 138 164 L 154 164 A 8 8 0 0 0 162 156 L 162 140" />
      </g>

      {/* Receipt Body */}
      <path
        d="
          M 72 54
          A 8 8 0 0 1 80 46
          L 120 46
          A 8 8 0 0 1 128 54
          L 128 148
          L 122 142
          L 116 148
          L 110 142
          L 100 148
          L 90 142
          L 84 148
          L 78 142
          L 72 148
          Z"
        fill={receiptBodyColor}
      />

      {/* Top lines on receipt (representing physical receipt text) */}
      <rect x="83" y="60" width="34" height="6" rx="3" fill={receiptTextColor} />
      <rect x="83" y="73" width="24" height="6" rx="3" fill={receiptTextColor} />

      {/* Golden Scan Line (Scan to Data line) */}
      <rect x="48" y="93" width="104" height="9" rx="4.5" fill={laserColor} />

      {/* Digital Data Bars (Data generated below scan line) */}
      <rect x="80" y="118" width="9" height="22" rx="3" fill={dataBarColor} />
      <rect x="94" y="110" width="9" height="30" rx="3" fill={dataBarColor} />
      <rect x="108" y="102" width="9" height="38" rx="3" fill={dataBarColor} />
    </svg>
  );
}

export default ReceiptIcon;
