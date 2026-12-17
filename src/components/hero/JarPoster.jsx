import { useId, useMemo } from 'react';
import { MARBLE_GROUPS } from '../../config/exams.js';
import { JAR, MARBLE_R, makeProjector } from '../../lib/jar3d.js';

// The 3D jar as a still picture: the same marbles in the same places, seen through the same
// camera, drawn as SVG. It shows while the 3D scene loads, and it is the whole jar with reduced
// animations, without WebGL, or on a slow device. No filters or blur: gradients and shapes only.

const W = 500;
const P = makeProjector(W);
const H = P.h;

/** Points around a circle of radius `r` at height `y`, projected. */
function ring(r, y, steps = 72) {
  const pts = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    pts.push(P.project([Math.cos(a) * r, y, Math.sin(a) * r]));
  }
  return pts;
}
const path = (pts, close = false) => pts.map((p, i) => `${i ? 'L' : 'M'}${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join(' ') + (close ? ' Z' : '');
/** The near (z > 0) or far half of a ring, from the left edge to the right edge. */
function half(r, y, near) {
  const pts = [];
  for (let i = 0; i <= 36; i++) {
    const a = Math.PI - (i / 36) * Math.PI; // from -x round to +x
    pts.push(P.project([Math.cos(a) * r, y, (near ? 1 : -1) * Math.sin(a) * r]));
  }
  return pts;
}

const BOTTOM = -0.12;
const GEOMETRY = (() => {
  const o = JAR.outer;
  const rimFar = half(o, JAR.height, false);
  const rimNear = half(o, JAR.height, true);
  const baseNear = half(o * 0.985, BOTTOM + 0.04, true);
  const left = [P.project([-o, JAR.height, 0]), P.project([-o, BOTTOM + 0.1, 0])];
  const right = [P.project([o, BOTTOM + 0.1, 0]), P.project([o, JAR.height, 0])];
  // Body: down the left side, along the near base, up the right side, back along the far rim.
  const body = path([...left, ...baseNear, ...right, ...[...rimFar].reverse()], true);
  const inner = ring(JAR.inner, JAR.height);
  const shadowC = P.project([0, BOTTOM, 0]);
  const shadowX = P.project([o * 1.25, BOTTOM, 0]);
  const shadowZ = P.project([0, BOTTOM, o * 1.1]);
  const glint = [P.project([-0.7, 0.35, 0.72]), P.project([-0.7, JAR.height - 0.3, 0.72])];
  return {
    body,
    rimFar: path(rimFar),
    rimNear: path(rimNear),
    rimInner: path(inner, true),
    sides: `${path(left)} ${path(right)}`,
    baseNear: path(baseNear),
    shadow: { cx: shadowC[0], cy: shadowC[1], rx: shadowX[0] - shadowC[0], ry: Math.max(18, shadowZ[1] - shadowC[1]) },
    glint,
  };
})();

/**
 * ids:   group id of each marble, in slot order.
 * slots: [x, y, z] of each marble (lib/jar3d.js).
 * upTo:  how many of them to draw (the rest are about to drop in).
 * label: given only when the picture stands alone (role="img"); otherwise it is decoration.
 */
export function JarPoster({ ids, slots, upTo = ids.length, label, className = '', style }) {
  const uid = useId().replace(/:/g, '');
  const marbles = useMemo(() => {
    const out = [];
    for (let i = 0; i < Math.min(upTo, ids.length); i++) {
      const [x, y, d, scale] = P.project(slots[i]);
      out.push({ g: ids[i], x, y, d, r: MARBLE_R * scale });
    }
    return out.sort((a, b) => b.d - a.d); // far ones first
  }, [ids, slots, upTo]);
  const g = GEOMETRY;
  const img = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true };
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} style={style} {...img}>
      <defs>
        <radialGradient id={`${uid}-shadow`}>
          <stop offset="0" style={{ stopColor: 'var(--ink)', stopOpacity: 0.2 }} />
          <stop offset="0.6" style={{ stopColor: 'var(--ink)', stopOpacity: 0.07 }} />
          <stop offset="1" style={{ stopColor: 'var(--ink)', stopOpacity: 0 }} />
        </radialGradient>
        {MARBLE_GROUPS.map((m) => (
          <radialGradient key={m.id} id={`${uid}-${m.id}`} cx="0.38" cy="0.32" r="0.75">
            <stop offset="0" style={{ stopColor: '#FFFFFF', stopOpacity: 0.85 }} />
            <stop offset="0.16" style={{ stopColor: `color-mix(in srgb, ${m.marble} 70%, #FFFFFF)` }} />
            <stop offset="0.5" style={{ stopColor: m.marble }} />
            <stop offset="1" style={{ stopColor: `color-mix(in srgb, ${m.marble} 55%, #000000)` }} />
          </radialGradient>
        ))}
        <linearGradient id={`${uid}-glass`} x1="0" x2="1" y1="0" y2="0">
          <stop offset="0" style={{ stopColor: 'var(--ink)', stopOpacity: 0.07 }} />
          <stop offset="0.18" style={{ stopColor: 'var(--surface)', stopOpacity: 0.16 }} />
          <stop offset="0.82" style={{ stopColor: 'var(--surface)', stopOpacity: 0.1 }} />
          <stop offset="1" style={{ stopColor: 'var(--ink)', stopOpacity: 0.08 }} />
        </linearGradient>
      </defs>
      <ellipse cx={g.shadow.cx} cy={g.shadow.cy} rx={g.shadow.rx} ry={g.shadow.ry} fill={`url(#${uid}-shadow)`} />
      {/* back of the glass */}
      <path d={g.body} style={{ fill: 'color-mix(in srgb, var(--primary) 3%, transparent)' }} />
      <path d={g.rimFar} fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.22" strokeWidth="2.5" />
      {marbles.map((m, i) => (
        <circle key={i} cx={m.x} cy={m.y} r={m.r} fill={`url(#${uid}-${m.g})`} />
      ))}
      {/* front of the glass */}
      <path d={g.body} fill={`url(#${uid}-glass)`} />
      <path d={g.sides} fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.2" strokeWidth="2" strokeLinecap="round" />
      <path d={g.baseNear} fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.22" strokeWidth="5" strokeLinecap="round" />
      <path d={g.rimNear} fill="none" style={{ stroke: 'var(--ink)' }} strokeOpacity="0.3" strokeWidth="3" strokeLinecap="round" />
      <path
        d={`M${g.glint[0][0]} ${g.glint[0][1]} L${g.glint[1][0]} ${g.glint[1][1]}`}
        stroke="#FFFFFF"
        strokeWidth="7"
        strokeLinecap="round"
        className="opacity-55 dark:opacity-15"
      />
    </svg>
  );
}
