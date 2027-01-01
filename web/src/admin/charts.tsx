import { useEffect, useRef, useState, type ReactNode } from 'react';
import { fmtCompact, fmtNumber } from './format';
import { VerifiedSeal } from './ui';

function useContainerWidth<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const update = () => setWidth(Math.max(0, Math.floor(node.getBoundingClientRect().width)));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

function niceMax(value: number): number {
  if (value <= 4) return 4;
  const power = 10 ** Math.floor(Math.log10(value));
  const fraction = value / power;
  const nice = fraction <= 1 ? 1 : fraction <= 2 ? 2 : fraction <= 5 ? 5 : 10;
  return nice * power;
}

export type LinePoint = { day: string; value: number };

function linePath(points: LinePoint[], x: (index: number) => number, y: (value: number) => number): string {
  return points.map((point, index) => `${index === 0 ? 'M' : 'L'}${x(index).toFixed(1)},${y(point.value).toFixed(1)}`).join(' ');
}

/**
 * Two-series attention chart. The solid blue line is the current range, the
 * dotted grey line is the comparison range aligned by index. Hover shows both
 * values for the day under the cursor.
 */
export function AttentionChart({
  current,
  previous,
  height = 208,
  currentLabel = 'This period',
  previousLabel = 'Previous period',
  dayLabel,
}: {
  current: LinePoint[];
  previous?: LinePoint[];
  height?: number;
  currentLabel?: string;
  previousLabel?: string;
  dayLabel?: (day: string) => string;
}) {
  const [ref, width] = useContainerWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const labelFor = dayLabel ?? ((day: string) => day);

  const pad = { left: 38, right: 12, top: 14, bottom: 26 };
  const W = Math.max(280, width);
  const H = height;
  const n = current.length;
  const plotW = W - pad.left - pad.right;
  const plotH = H - pad.top - pad.bottom;

  const values = [...current.map((p) => p.value), ...(previous ?? []).map((p) => p.value)];
  const max = niceMax(Math.max(1, ...values));
  const x = (index: number) => (n <= 1 ? pad.left + plotW / 2 : pad.left + (index / (n - 1)) * plotW);
  const y = (value: number) => pad.top + (1 - value / max) * plotH;
  const ticks = [0, max / 2, max];
  const labelStep = Math.max(1, Math.ceil(n / 6));
  const hasPrevious = Boolean(previous && previous.length === n);

  const onMove = (event: React.MouseEvent<SVGSVGElement>) => {
    if (n === 0) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const px = event.clientX - rect.left;
    const ratio = (px - pad.left) / Math.max(1, plotW);
    const index = Math.round(Math.min(1, Math.max(0, ratio)) * (n - 1));
    setHover(index);
  };

  const hovered = hover !== null && hover < n ? hover : null;
  const tooltipLeft = hovered !== null ? Math.min(W - 84, Math.max(84, x(hovered))) : 0;

  return (
    <div className="adm-chart" ref={ref}>
      <div className="adm-chart__legend">
        <span>
          <i className="adm-chart__key adm-chart__key--current" />
          {currentLabel}
        </span>
        {hasPrevious && (
          <span>
            <i className="adm-chart__key adm-chart__key--previous" />
            {previousLabel}
          </span>
        )}
      </div>
      {width > 0 && n > 0 && (
        <div className="adm-chart__frame" onMouseLeave={() => setHover(null)}>
          <svg width={W} height={H} onMouseMove={onMove} role="img" aria-label={`${currentLabel} by day`}>
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={pad.left} x2={W - pad.right} y1={y(tick)} y2={y(tick)} className="adm-chart__grid" />
                <text x={pad.left - 9} y={y(tick) + 3.5} textAnchor="end" className="adm-chart__axis">
                  {fmtCompact(tick)}
                </text>
              </g>
            ))}
            {current.map((point, index) => {
              if (index % labelStep !== 0) return null;
              if (index !== 0 && n - 1 - index < labelStep / 2 && index !== n - 1) return null;
              return (
                <text key={point.day} x={x(index)} y={H - 7} textAnchor="middle" className="adm-chart__axis">
                  {labelFor(point.day)}
                </text>
              );
            })}
            {n > 1 && (
              <path
                d={`${linePath(current, x, y)} L${x(n - 1).toFixed(1)},${y(0).toFixed(1)} L${x(0).toFixed(1)},${y(0).toFixed(1)} Z`}
                className="adm-chart__area"
              />
            )}
            {hasPrevious && previous && (
              <path d={linePath(previous, x, y)} className="adm-chart__line adm-chart__line--previous" />
            )}
            {n > 1 && <path d={linePath(current, x, y)} className="adm-chart__line adm-chart__line--current" />}
            {n === 1 && <circle cx={x(0)} cy={y(current[0].value)} r={4} className="adm-chart__dot" />}
            {hovered !== null && (
              <g>
                <line x1={x(hovered)} x2={x(hovered)} y1={pad.top} y2={H - pad.bottom} className="adm-chart__cross" />
                {hasPrevious && previous && (
                  <circle cx={x(hovered)} cy={y(previous[hovered].value)} r={3.4} className="adm-chart__dot adm-chart__dot--previous" />
                )}
                <circle cx={x(hovered)} cy={y(current[hovered].value)} r={4.2} className="adm-chart__dot" />
              </g>
            )}
          </svg>
          {hovered !== null && (
            <div className="adm-chart__tip" style={{ left: tooltipLeft }}>
              <span className="adm-chart__tip-day">{labelFor(current[hovered].day)}</span>
              <span>
                <i className="adm-chart__key adm-chart__key--current" />
                {currentLabel}
                <b>{fmtNumber(current[hovered].value)}</b>
              </span>
              {hasPrevious && previous && (
                <span>
                  <i className="adm-chart__key adm-chart__key--previous" />
                  {previousLabel}
                  <b>{fmtNumber(previous[hovered].value)}</b>
                </span>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export type BarItem = {
  key: string;
  label: string;
  value: number;
  sub?: ReactNode;
  icon?: ReactNode;
  verified?: boolean;
};

/** Horizontal ranking bars used for top apps / categories / developers. */
export function BarList({ items, emptyLabel = 'Nothing here yet.' }: { items: BarItem[]; emptyLabel?: string }) {
  if (!items.length) return <p className="adm-muted-note">{emptyLabel}</p>;
  const max = Math.max(1, ...items.map((item) => item.value));
  return (
    <ol className="adm-barlist">
      {items.map((item) => (
        <li key={item.key} className="adm-barlist__row">
          <div className="adm-barlist__top">
            <span className="adm-barlist__label">
              {item.icon}
              <span className="adm-barlist__name">{item.label}</span>
              {item.verified && <VerifiedSeal size={14} />}
            </span>
            <span className="adm-barlist__value">{fmtNumber(item.value)}</span>
          </div>
          <div className="adm-barlist__track" aria-hidden="true">
            <span style={{ width: `${Math.max(2, (item.value / max) * 100)}%` }} />
          </div>
          {item.sub && <div className="adm-barlist__sub">{item.sub}</div>}
        </li>
      ))}
    </ol>
  );
}
