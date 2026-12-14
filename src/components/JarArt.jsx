import { useId, useMemo } from 'react';
import { MARBLE_GROUPS } from '../config/exams.js';
import { BODY_PATH, JAR_VISIBLE_MAX, MARBLE_R, VIEW_H, VIEW_W, groupTotal, packedSlots, rng, visibleMarbles } from '../lib/jarGeometry.js';

export { groupCountsFrom } from '../lib/jarGeometry.js';

// The glass jar in two SVG layers, so marbles (SVG circles here, or the Matter.js canvas in
// MarbleJar) sit between them:
//   back:  marigold glow (only its opacity grows as the jar fills), baked oval shadow, glass tint
//   front: darker base, glass edge and lip, soft vertical highlight stripe
// No CSS filters, blur or box shadows anywhere.

const SLOTS = packedSlots();
const CAPACITY = Math.min(SLOTS.length, JAR_VISIBLE_MAX);

/** 0 to 1: how full the jar looks, for the glow. */
export const fillOf = (visible) => Math.min(1, visible / CAPACITY);

export function JarBack({ fill, className = '' }) {
  const uid = useId().replace(/:/g, '');
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className={className} aria-hidden="true">
      <defs>
        <radialGradient id={`${uid}-glow`}>
          <stop offset="0" style={{ stopColor: 'var(--reward)', stopOpacity: 0.55 }} />
          <stop offset="1" style={{ stopColor: 'var(--reward)', stopOpacity: 0 }} />
        </radialGradient>
        <radialGradient id={`${uid}-shadow`}>
          <stop offset="0" style={{ stopColor: 'var(--ink)', stopOpacity: 0.22 }} />
          <stop offset="1" style={{ stopColor: 'var(--ink)', stopOpacity: 0 }} />
        </radialGradient>
      </defs>
      <ellipse
        cx="150"
        cy="200"
        rx="150"
        ry="160"
        fill={`url(#${uid}-glow)`}
        style={{ opacity: 0.15 + 0.45 * fill, transition: 'opacity 1.2s ease-out' }}
      />
      <ellipse cx="150" cy="336" rx="118" ry="11" fill={`url(#${uid}-shadow)`} />
      <path d={BODY_PATH} style={{ fill: 'color-mix(in srgb, var(--primary) 5%, var(--surface))' }} />
    </svg>
  );
}

export function JarFront({ className = '' }) {
  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className={className} aria-hidden="true">
      <path d="M52 318 C62 326 70 327 82 327 L218 327 C230 327 238 326 248 318" fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.16" strokeWidth="5" strokeLinecap="round" />
      <path d={BODY_PATH} fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.3" strokeWidth="2" strokeLinejoin="round" />
      <rect x="96" y="30" width="108" height="12" rx="4" style={{ fill: 'var(--surface-2)', stroke: 'var(--ink)' }} strokeOpacity="0.3" strokeWidth="2" />
      <rect x="58" y="120" width="9" height="160" rx="4.5" fill="#FFFFFF" className="opacity-50 dark:opacity-15" />
      <rect x="72" y="128" width="3" height="90" rx="1.5" fill="#FFFFFF" className="opacity-40 dark:opacity-10" />
    </svg>
  );
}

/** Marbles packed from the bottom in hex rows, as plain SVG: the reduced-motion jar. */
export function StaticMarbles({ groupCounts, className = '' }) {
  const uid = useId().replace(/:/g, '');
  const total = groupTotal(groupCounts);
  const key = MARBLE_GROUPS.map((g) => groupCounts[g.id] || 0).join(',');
  const marbles = useMemo(() => {
    const ids = visibleMarbles(groupCounts, CAPACITY);
    const rand = rng(total * 104729 + 3);
    return ids.map((g, i) => {
      const [cx, cy] = SLOTS[i];
      return { g, cx: cx + (rand() - 0.5) * 2, cy, r: MARBLE_R * (0.95 + rand() * 0.1) };
    });
    // `key` stands in for the counts object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return (
    <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className={className} aria-hidden="true">
      <defs>
        {MARBLE_GROUPS.map((g) => (
          <radialGradient key={g.id} id={`${uid}-${g.id}`} cx="0.36" cy="0.3" r="0.78">
            <stop offset="0" style={{ stopColor: '#FFFFFF', stopOpacity: 0.9 }} />
            <stop offset="0.22" style={{ stopColor: g.marble }} />
            <stop offset="0.82" style={{ stopColor: g.marble }} />
            <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${g.marble} 62%, #000)` }} />
          </radialGradient>
        ))}
      </defs>
      {marbles.map((m, i) => (
        <circle
          key={i}
          cx={m.cx}
          cy={m.cy}
          r={m.r}
          fill={`url(#${uid}-${m.g})`}
          style={{ stroke: `color-mix(in srgb, var(--marble-${m.g}) 60%, #000)` }}
          strokeWidth="0.8"
        />
      ))}
    </svg>
  );
}

/**
 * The whole static jar as one picture: `groupCounts` is { verbal: 12, quant: 3, ... }.
 * Up to 80 marbles are drawn (in proportion); the total keeps counting.
 */
export function JarArt({ groupCounts, className = '', label }) {
  const total = groupTotal(groupCounts);
  const layer = 'absolute inset-0 h-full w-full';
  return (
    <div role="img" aria-label={label ?? `Marble jar with ${total} ${total === 1 ? 'marble' : 'marbles'}`} className={`relative aspect-[5/6] ${className}`}>
      <JarBack fill={fillOf(Math.min(total, CAPACITY))} className={layer} />
      <StaticMarbles groupCounts={groupCounts} className={layer} />
      <JarFront className={layer} />
    </div>
  );
}
