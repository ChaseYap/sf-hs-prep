// The dashboard's small SVG charts. No chart library: three plain components, loaded only with
// the dashboard. Marks follow the chart rules in docs/design-plan.md (step 8): 2 px lines, 8 px
// dots with a 2 px surface ring, columns at most 24 px wide with 4 px rounded tops, hairline
// gridlines, text in text colors only. Every chart has a table view beside it, so hover and
// keyboard readouts add detail but never hide it.
import { useLayoutEffect, useRef, useState } from 'react';

/** The element's width in CSS px, kept current with a ResizeObserver. */
function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

/**
 * Hover and keyboard reading for a chart of `n` marks: the pointer snaps to the nearest mark,
 * arrow keys step through them while the chart has focus.
 */
function useReadout(n, indexAt) {
  const [active, setActive] = useState(null);
  const clamp = (i) => Math.max(0, Math.min(n - 1, i));
  return {
    active: active === null || active >= n ? null : active,
    wrapProps: {
      tabIndex: 0,
      onPointerMove: (e) => {
        const r = e.currentTarget.getBoundingClientRect();
        setActive(clamp(indexAt(e.clientX - r.left)));
      },
      onPointerLeave: () => setActive(null),
      onFocus: () => setActive(n - 1),
      onBlur: () => setActive(null),
      onKeyDown: (e) => {
        const step = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
        if (step) setActive((a) => clamp((a ?? n - 1) + step));
        else if (e.key === 'Home') setActive(0);
        else if (e.key === 'End') setActive(n - 1);
        else return;
        e.preventDefault();
        e.stopPropagation();
      },
    },
  };
}

/** A small readout box above the chart: value first, detail after. */
function Tooltip({ x, width, value, detail }) {
  const w = 168;
  const left = Math.max(0, Math.min(width - w, x - w / 2));
  return (
    <div className="pointer-events-none absolute top-0 rounded-tight border border-field bg-surface px-2.5 py-1.5 t-small" style={{ left, width: w }}>
      <span className="block font-semibold tnum">{value}</span>
      <span className="block text-ink-muted">{detail}</span>
    </div>
  );
}

const TICK = { fontSize: 12, fill: 'var(--text-muted)' };

/**
 * Scores over time: one line, one dot per score (0 to 100%), the latest one labeled.
 * points = [{ pct, ... }]; read(p) = { value, detail } for the readout.
 */
export function ScoreChart({ points, label, read, xLabels }) {
  const [ref, width] = useWidth();
  const H = 232;
  const M = { l: 44, r: 52, t: 64, b: 28 }; // the top margin is the readout's room
  const n = points.length;
  const pw = Math.max(0, width - M.l - M.r);
  const ph = H - M.t - M.b;
  const x = (i) => M.l + (n <= 1 ? pw / 2 : (i * pw) / (n - 1));
  const y = (v) => M.t + ph * (1 - v / 100);
  const { active, wrapProps } = useReadout(n, (px) => (n <= 1 ? 0 : Math.round(((px - M.l) / pw) * (n - 1))));
  const last = points[n - 1];
  const r = active !== null ? read(points[active]) : null;

  return (
    <div ref={ref} className="relative rounded-tight" aria-label={`${label}. Arrow keys read each score.`} role="group" {...wrapProps}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true" className="chart-in block touch-pan-y">
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={M.l} x2={width - M.r} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth="1" />
              <text x={M.l - 8} y={y(v) + 4} textAnchor="end" style={TICK}>
                {v}%
              </text>
            </g>
          ))}
          <text x={M.l} y={H - 6} style={TICK}>
            {xLabels[0]}
          </text>
          {n > 1 && (
            <text x={width - M.r} y={H - 6} textAnchor="end" style={TICK}>
              {xLabels[1]}
            </text>
          )}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={M.t - 4} y2={M.t + ph} stroke="var(--field)" strokeWidth="1" />}
          <g>
            {n > 1 && (
              <polyline
                points={points.map((p, i) => `${x(i)},${y(p.pct)}`).join(' ')}
                fill="none"
                stroke="var(--accent)"
                strokeWidth="2"
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            )}
            {points.map((p, i) => (
              <circle key={p.id} cx={x(i)} cy={y(p.pct)} r={i === active ? 5.5 : 4} fill="var(--accent)" stroke="var(--surface)" strokeWidth="2" />
            ))}
            <text x={x(n - 1) + 10} y={y(last.pct) + 5} style={{ fontSize: 14, fontWeight: 600, fill: 'var(--text)' }} className="tnum">
              {last.pct}%
            </text>
          </g>
        </svg>
      )}
      {r && <Tooltip x={x(active)} width={width} value={r.value} detail={r.detail} />}
      <p aria-live="polite" className="sr-only">
        {r ? `${r.value}, ${r.detail}` : ''}
      </p>
    </div>
  );
}

/** Rounded-top column path: square at the baseline, 4 px corners at the data end. */
function columnPath(x0, x1, top, base) {
  const r = Math.min(4, (x1 - x0) / 2, base - top);
  return `M${x0},${base}V${top + r}A${r},${r} 0 0 1 ${x0 + r},${top}H${x1 - r}A${r},${r} 0 0 1 ${x1},${top + r}V${base}Z`;
}

/** A round top for the axis: 10, 30, 60, then whole half hours. */
function niceMax(v) {
  for (const top of [10, 20, 40, 60]) if (v <= top * 0.85) return top; // room above the tallest column for its label
  return Math.ceil(v / 0.85 / 30) * 30;
}

/**
 * Minutes per day as columns; the busiest day carries its value, the rest are in the readout
 * and the table. days = [{ key, seconds }]; read(d) = { value, detail }.
 */
export function MinutesChart({ days, label, read, xLabels }) {
  const [ref, width] = useWidth();
  const H = 196;
  const M = { l: 52, r: 8, t: 64, b: 26 };
  const n = days.length;
  const pw = Math.max(0, width - M.l - M.r);
  const ph = H - M.t - M.b;
  const slot = pw / n;
  const bw = Math.min(24, slot * 0.62);
  const mins = days.map((d) => d.seconds / 60);
  const top = niceMax(Math.max(...mins));
  const base = M.t + ph;
  const yOf = (v) => base - (ph * v) / top;
  const busiest = mins.indexOf(Math.max(...mins));
  const { active, wrapProps } = useReadout(n, (px) => Math.floor((px - M.l) / slot));
  const r = active !== null ? read(days[active]) : null;
  const cx = (i) => M.l + slot * i + slot / 2;

  return (
    <div ref={ref} className="relative rounded-tight" aria-label={`${label}. Arrow keys read each day.`} role="group" {...wrapProps}>
      {width > 0 && (
        <svg width={width} height={H} aria-hidden="true" className="block touch-pan-y">
          {[0, top / 2, top].map((v) => (
            <g key={v}>
              <line x1={M.l} x2={width - M.r} y1={yOf(v)} y2={yOf(v)} stroke="var(--border)" strokeWidth="1" />
              <text x={M.l - 8} y={yOf(v) + 4} textAnchor="end" style={TICK}>
                {v === 0 ? '0' : `${v} min`}
              </text>
            </g>
          ))}
          <text x={cx(0) - bw / 2} y={H - 6} style={TICK}>
            {xLabels[0]}
          </text>
          <text x={cx(n - 1) + bw / 2} y={H - 6} textAnchor="end" style={TICK}>
            {xLabels[1]}
          </text>
          {mins.map((v, i) => {
            if (v <= 0) return null;
            const h = Math.max(2, base - yOf(v));
            return (
              <path
                key={days[i].key}
                d={columnPath(cx(i) - bw / 2, cx(i) + bw / 2, base - h, base)}
                fill="var(--accent)"
                opacity={active === null || active === i ? 1 : 0.55}
                className="grow-col"
                style={{ '--i': i }}
              />
            );
          })}
          {mins[busiest] > 0 && active === null && (
            <text x={cx(busiest)} y={yOf(mins[busiest]) - 8} textAnchor="middle" style={{ fontSize: 13, fontWeight: 600, fill: 'var(--text)' }} className="tnum">
              {Math.round(mins[busiest])} min
            </text>
          )}
        </svg>
      )}
      {r && <Tooltip x={cx(active)} width={width} value={r.value} detail={r.detail} />}
      <p aria-live="polite" className="sr-only">
        {r ? `${r.value}, ${r.detail}` : ''}
      </p>
    </div>
  );
}

/**
 * A trend line with no axes, for a row of numbers (weeks). Gaps where a week has no answers;
 * the latest value gets the end dot. Decorative beside its numbers: the table view has them all.
 * The hairline under it marks zero, so it's drawn only when the scale starts at zero.
 */
export function Sparkline({ values, min = 0, max, color, width = 128, height = 36 }) {
  const pad = 6;
  const n = values.length;
  const x = (i) => pad + (i * (width - 2 * pad)) / Math.max(1, n - 1);
  const y = (v) => pad + (height - 2 * pad) * (1 - (Math.min(Math.max(v, min), max) - min) / (max - min));
  const runs = [];
  let run = [];
  values.forEach((v, i) => {
    if (v === null) {
      if (run.length) runs.push(run);
      run = [];
    } else run.push(i);
  });
  if (run.length) runs.push(run);
  let lastIdx = -1;
  values.forEach((v, i) => {
    if (v !== null) lastIdx = i;
  });
  return (
    <svg width={width} height={height} aria-hidden="true" className="chart-in block shrink-0">
      {min === 0 && <line x1={pad} x2={width - pad} y1={height - pad} y2={height - pad} stroke="var(--border)" strokeWidth="1" />}
      <g>
        {runs.map((r) =>
          r.length > 1 ? (
            <polyline
              key={r[0]}
              points={r.map((i) => `${x(i)},${y(values[i])}`).join(' ')}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ) : (
            r[0] !== lastIdx && <circle key={r[0]} cx={x(r[0])} cy={y(values[r[0]])} r="2.5" fill={color} />
          ),
        )}
        {lastIdx >= 0 && <circle cx={x(lastIdx)} cy={y(values[lastIdx])} r="4" fill={color} stroke="var(--surface)" strokeWidth="2" />}
      </g>
    </svg>
  );
}
