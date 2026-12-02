import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/** Categorical series colors, fixed order (validated palette, light/dark via CSS vars). */
export const SERIES = ['var(--s1)', 'var(--s2)', 'var(--s3)', 'var(--s4)'];

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(320);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function niceTicks(max: number, count = 4): number[] {
  if (max <= 0) return [0, 1];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? raw;
  const top = Math.ceil(max / step) * step;
  const ticks: number[] = [];
  for (let v = 0; v <= top + step / 2; v += step) ticks.push(Math.round(v * 1000) / 1000);
  return ticks;
}

/** Bar with a 4px rounded data end and a square baseline end. */
function barPath(x: number, y: number, w: number, h: number) {
  if (h <= 0) return '';
  const r = Math.min(4, w / 2, h);
  return `M${x},${y + h}V${y + r}Q${x},${y} ${x + r},${y}H${x + w - r}Q${x + w},${y} ${x + w},${y + r}V${y + h}Z`;
}

const PAD = { l: 34, r: 8, t: 10, b: 24 };

function Tooltip({ x, y, children }: { x: number; y: number; children: ReactNode }) {
  return (
    <div className="tooltip" style={{ left: x, top: y }}>
      {children}
    </div>
  );
}

function YAxis({ ticks, y, width, fmt }: { ticks: number[]; y: (v: number) => number; width: number; fmt: (v: number) => string }) {
  return (
    <g className="axis">
      {ticks.map((t) => (
        <g key={t}>
          <line className={t === 0 ? 'baseline' : 'gridline'} x1={PAD.l} x2={width - PAD.r} y1={y(t)} y2={y(t)} />
          <text x={PAD.l - 6} y={y(t)} dy="0.32em" textAnchor="end">
            {fmt(t)}
          </text>
        </g>
      ))}
    </g>
  );
}

function XLabels({ labels, x, height, every }: { labels: string[]; x: (i: number) => number; height: number; every: number }) {
  return (
    <g className="axis">
      {labels.map((l, i) =>
        i % every === 0 || i === labels.length - 1 ? (
          <text key={i} x={x(i)} y={height - 6} textAnchor="middle">
            {l}
          </text>
        ) : null,
      )}
    </g>
  );
}

export interface BarDatum {
  key: string;
  label: string;
  value: number;
  color?: string;
  tip: ReactNode;
}

export function BarChart({
  data,
  height = 200,
  fmt = (v) => String(v),
  bands = [],
  ariaLabel,
}: {
  data: BarDatum[];
  height?: number;
  fmt?: (v: number) => string;
  bands?: { from: number; to: number; label: string }[];
  ariaLabel: string;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const bandMax = bands.length ? Math.max(...bands.map((b) => b.to)) : 0;
  const maxV = Math.max(...data.map((d) => d.value), 0);
  // Show reference bands only when the data reaches near them, so they never flatten small bars.
  const shownBands = bands.filter((b) => b.from <= maxV * 1.25);
  const ticks = niceTicks(Math.max(maxV, shownBands.length ? Math.min(bandMax, Math.max(...shownBands.map((b) => b.to))) : 0));
  const top = ticks[ticks.length - 1];
  const innerW = width - PAD.l - PAD.r;
  const slot = data.length ? innerW / data.length : innerW;
  const bw = Math.max(3, Math.min(24, slot - 2));
  const x = (i: number) => PAD.l + slot * i + slot / 2;
  const y = (v: number) => PAD.t + (height - PAD.t - PAD.b) * (1 - v / top);
  const every = Math.max(1, Math.ceil(data.length / Math.max(1, Math.floor(innerW / 44))));

  return (
    <div className="chart" ref={ref} onPointerLeave={() => setHover(null)}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel}>
        {shownBands.map((b) => (
          <g key={b.label}>
            <rect className="band" x={PAD.l} width={innerW} y={y(Math.min(b.to, top))} height={Math.max(0, y(b.from) - y(Math.min(b.to, top)))} />
            <text className="band-label" x={width - PAD.r - 4} y={y(Math.min(b.to, top)) + 12} textAnchor="end">
              {b.label}
            </text>
          </g>
        ))}
        <YAxis ticks={ticks} y={y} width={width} fmt={fmt} />
        {data.map((d, i) => (
          <path
            key={d.key}
            d={barPath(x(i) - bw / 2, y(d.value), bw, y(0) - y(d.value))}
            fill={d.color ?? SERIES[0]}
            opacity={hover == null || hover === i ? 1 : 0.45}
          />
        ))}
        <XLabels labels={data.map((d) => d.label)} x={x} height={height} every={every} />
        {data.map((d, i) => (
          <rect
            key={d.key + '-hit'}
            x={PAD.l + slot * i}
            y={PAD.t}
            width={slot}
            height={height - PAD.t - PAD.b}
            fill="transparent"
            onPointerEnter={() => setHover(i)}
            onPointerDown={() => setHover(i)}
          />
        ))}
      </svg>
      {hover != null && data[hover] && (
        <Tooltip x={Math.min(Math.max(x(hover), 70), width - 70)} y={y(data[hover].value)}>
          {data[hover].tip}
        </Tooltip>
      )}
    </div>
  );
}

export interface LineSeries {
  name: string;
  color: string;
  values: (number | null)[];
  dashed?: boolean;
}

export function LineChart({
  labels,
  series,
  height = 200,
  fmt = (v) => String(v),
  tipFmt = fmt,
  ariaLabel,
  minZero = false,
}: {
  labels: string[];
  series: LineSeries[];
  height?: number;
  fmt?: (v: number) => string;
  tipFmt?: (v: number) => string;
  ariaLabel: string;
  minZero?: boolean;
}) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const all = series.flatMap((s) => s.values.filter((v): v is number => v != null));
  const maxV = Math.max(...all, 1);
  const minRaw = minZero ? 0 : Math.min(...all, maxV);
  // Non-zero baseline for weights: start below the data with a nice step.
  const ticksFull = niceTicks(maxV - (minZero ? 0 : minRaw * 0.85));
  const step = ticksFull[1] - ticksFull[0];
  const lo = minZero ? 0 : Math.max(0, Math.floor((minRaw * 0.92) / step) * step);
  const ticks: number[] = [];
  for (let v = lo; v <= maxV + step * 0.999; v += step) ticks.push(Math.round(v * 1000) / 1000);
  if (ticks[ticks.length - 1] < maxV) ticks.push(ticks[ticks.length - 1] + step);
  const top = ticks[ticks.length - 1];
  const innerW = width - PAD.l - PAD.r;
  const n = labels.length;
  const x = (i: number) => PAD.l + (n <= 1 ? innerW / 2 : (innerW * i) / (n - 1));
  const y = (v: number) => PAD.t + (height - PAD.t - PAD.b) * (1 - (v - lo) / (top - lo || 1));
  const every = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(innerW / 52))));

  const onMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - r.left;
    const i = n <= 1 ? 0 : Math.round(((px - PAD.l) / innerW) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  };

  return (
    <div className="chart" ref={ref}>
      <svg width={width} height={height} role="img" aria-label={ariaLabel} onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}>
        <YAxis ticks={ticks} y={y} width={width} fmt={fmt} />
        {hover != null && <line x1={x(hover)} x2={x(hover)} y1={PAD.t} y2={height - PAD.b} stroke="var(--ink-3)" strokeDasharray="2 3" />}
        {series.map((s) => {
          let d = '';
          s.values.forEach((v, i) => {
            if (v == null) return;
            d += `${d ? 'L' : 'M'}${x(i)},${y(v)}`;
          });
          return (
            <g key={s.name}>
              <path d={d} fill="none" stroke={s.color} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" strokeDasharray={s.dashed ? '4 4' : undefined} />
              {s.values.map((v, i) =>
                v == null || (n > 14 && i !== n - 1 && i !== hover) ? null : (
                  <circle key={i} cx={x(i)} cy={y(v)} r={4} fill={s.color} stroke="var(--surface)" strokeWidth={2} />
                ),
              )}
            </g>
          );
        })}
        <XLabels labels={labels} x={x} height={height} every={every} />
      </svg>
      {hover != null && (
        <Tooltip x={Math.min(Math.max(x(hover), 70), width - 70)} y={PAD.t + 8}>
          <div>
            <b>{labels[hover]}</b>
          </div>
          {series.map((s) =>
            s.values[hover] == null ? null : (
              <div className="t-row" key={s.name}>
                <span className="row" style={{ gap: 6 }}>
                  <i className="dot" style={{ background: s.color }} /> {s.name}
                </span>
                <b>{tipFmt(s.values[hover] as number)}</b>
              </div>
            ),
          )}
        </Tooltip>
      )}
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.name}>
              <i className="dot" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Grouped horizontal bars: one group per category, one bar per series. Long names fit on phones. */
export function GroupedHBars({
  groups,
  series,
  fmt = (v) => String(v),
}: {
  groups: { label: string; values: (number | null)[] }[];
  series: { name: string; color: string }[];
  fmt?: (v: number) => string;
}) {
  const max = Math.max(1, ...groups.flatMap((g) => g.values.map((v) => v ?? 0)));
  return (
    <div className="stack" style={{ gap: 14 }}>
      {groups.map((g) => (
        <div key={g.label}>
          <div className="small ellipsis" style={{ marginBottom: 6, fontWeight: 550 }}>
            {g.label}
          </div>
          <div style={{ display: 'grid', gap: 2 }}>
            {g.values.map((v, i) => (
              <div key={i} className="row" style={{ gap: 8 }} title={`${series[i].name}: ${v == null ? '—' : fmt(v)}`}>
                <div style={{ flex: 1, height: 12 }}>
                  {v != null && v > 0 && (
                    <div
                      style={{
                        width: `${(v / max) * 100}%`,
                        height: '100%',
                        background: series[i].color,
                        borderRadius: '0 4px 4px 0',
                        minWidth: 2,
                      }}
                    />
                  )}
                </div>
                <span className="xs num muted" style={{ width: 56, textAlign: 'right' }}>
                  {v == null ? '—' : fmt(v)}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
      <div className="legend">
        {series.map((s) => (
          <span key={s.name}>
            <i className="dot" style={{ background: s.color }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}
