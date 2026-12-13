'use client';

import { useRef, useState } from 'react';
import styles from './Dashboard.module.css';

export interface ChartPoint {
  /** First day of the bucket, YYYY-MM-DD. */
  start: string;
  /** What the tooltip calls it, e.g. "8 Dec 2026" or "Week of 1 Dec 2026". */
  label: string;
  value: number;
}

interface Props {
  points: ChartPoint[];
  format: (n: number) => string;
  /** Read out by screen readers, e.g. "Expenses per day, last 30 days". */
  description: string;
}

const W = 1000; // drawing units; the SVG stretches to the card's width
const H = 220;
const PAD_TOP = 12;

/** A rounded-up axis maximum: 1, 2 or 5 times a power of ten. */
function niceMax(max: number): number {
  if (max <= 0) return 1;
  const power = 10 ** Math.floor(Math.log10(max));
  for (const step of [1, 2, 5, 10]) if (step * power >= max) return step * power;
  return 10 * power;
}

/** One series over time: a 2px line, a light wash below, a crosshair and tooltip on hover. */
export function SpendingChart({ points, format, description }: Props) {
  const [hover, setHover] = useState<number | null>(null);
  const plotRef = useRef<HTMLDivElement>(null);

  const top = niceMax(Math.max(0, ...points.map((p) => p.value)));
  const x = (i: number) => (points.length <= 1 ? W / 2 : (i / (points.length - 1)) * W);
  const y = (v: number) => PAD_TOP + (1 - v / top) * (H - PAD_TOP);

  const line = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${x(i).toFixed(1)},${y(p.value).toFixed(1)}`).join(' ');
  const area = points.length ? `${line} L${x(points.length - 1)},${H} L${x(0)},${H} Z` : '';
  const ticks = [top, top / 2, 0];

  const pick = (clientX: number) => {
    const box = plotRef.current?.getBoundingClientRect();
    if (!box || points.length === 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - box.left) / box.width));
    setHover(Math.round(ratio * (points.length - 1)));
  };

  const hovered = hover !== null ? points[hover] : null;
  const leftPct = hover !== null ? (x(hover) / W) * 100 : 0;
  const labelIdx = points.length > 2 ? [0, Math.floor((points.length - 1) / 2), points.length - 1] : points.map((_, i) => i);

  return (
    <div className={styles.chart}>
      <div className={styles.chartBody}>
        {/* Y axis: three values, recessive */}
        <div className={styles.yAxis} aria-hidden>
          {ticks.map((t) => (
            <span key={t}>{format(t)}</span>
          ))}
        </div>

        <div className={styles.plotColumn}>
        <div
          ref={plotRef}
          className={styles.plot}
          role="img"
          aria-label={description}
          tabIndex={0}
          onPointerMove={(e) => pick(e.clientX)}
          onPointerLeave={() => setHover(null)}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (!points.length) return;
            if (e.key === 'ArrowRight') setHover((h) => Math.min(points.length - 1, (h ?? -1) + 1));
            if (e.key === 'ArrowLeft') setHover((h) => Math.max(0, (h ?? points.length) - 1));
            if (e.key === 'Escape') setHover(null);
          }}
        >
          <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className={styles.svg} aria-hidden>
            {ticks.map((t) => (
              <line key={t} x1={0} x2={W} y1={y(t)} y2={y(t)} className={styles.grid} vectorEffect="non-scaling-stroke" />
            ))}
            <path d={area} className={styles.area} />
            <path d={line} className={styles.line} vectorEffect="non-scaling-stroke" />
            {hover !== null && (
              <line x1={x(hover)} x2={x(hover)} y1={0} y2={H} className={styles.crosshair} vectorEffect="non-scaling-stroke" />
            )}
          </svg>

          {hovered && (
            <>
              <span
                className={styles.dot}
                style={{ left: `${leftPct}%`, top: `${(y(hovered.value) / H) * 100}%` }}
                aria-hidden
              />
              <div
                className={`${styles.tooltip} ${leftPct > 70 ? styles.tooltipLeft : ''}`}
                style={{ left: `${leftPct}%` }}
                role="status"
              >
                <span className={styles.tooltipLabel}>{hovered.label}</span>
                <span className={styles.tooltipValue}>{format(hovered.value)}</span>
              </div>
            </>
          )}
        </div>
        {/* X axis: first, middle and last bucket */}
        <div className={styles.xAxis} aria-hidden>
          {labelIdx.map((i) => (
            <span key={i} style={{ left: `${(x(i) / W) * 100}%` }} className={i === 0 ? styles.xFirst : i === points.length - 1 ? styles.xLast : ''}>
              {points[i].label.replace(/^Week of /, '')}
            </span>
          ))}
        </div>
        </div>
      </div>

    </div>
  );
}
