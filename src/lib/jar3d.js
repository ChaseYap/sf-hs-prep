// Shared shape of Home's 3D marble jar, in scene units (the jar is 2 wide). The 3D scene
// (components/hero/JarScene.jsx) and its still picture (components/hero/JarPoster.jsx) both use
// these numbers and the same camera, so the picture lines up with the scene that replaces it.
// Plain math only: no three.js here, so the still picture costs nothing to draw.
import { MARBLE_GROUPS } from '../config/exams.js';
import { rng, visibleMarbles } from './jarGeometry.js';

export const JAR = {
  /** Inside radius of the glass (where the physics walls are). */
  inner: 0.95,
  /** Outside radius of the glass. */
  outer: 1.0,
  /** Height of the rim above the floor. */
  height: 2.25,
  /** Rounding of the bottom edge. */
  base: 0.16,
};

/** Marble radius. */
export const MARBLE_R = 0.15;

/** At most this many marbles are drawn (the jar is nearly full); the saved total keeps counting. */
export const HERO_VISIBLE_MAX = 160;

/** The camera: a little above the jar, looking down into it. */
export const CAMERA = { position: [0, 3.55, 7.1], target: [0, 0.98, 0], fov: 27 };

/** Width over height of the hero picture and canvas. */
export const ASPECT = 5 / 6;

/** Dynamic (moving) marbles by quality tier: desktop, then mid, then phones and slow devices. */
export const BODY_CAP = { high: 30, mid: 18, low: 12 };

const GAP = 0.004;

/**
 * Marble centers, packed in close layers from the floor up, inside the glass. In each layer the
 * slots near the middle come first (with a little randomness), so a part-filled top layer forms
 * a low mound, like poured marbles. Deterministic: the same order every time.
 */
export function packSlots3d(max = HERO_VISIBLE_MAX + BODY_CAP.high) {
  const r = MARBLE_R;
  const pitch = 2 * r + GAP;
  const dy = pitch * Math.sqrt(2 / 3);
  const rc = JAR.inner - r - GAP;
  const rand = rng(97);
  const rowH = (pitch * Math.sqrt(3)) / 2;
  // Close packing: each layer sits in the hollows of the one below (A, B, C, A, ...).
  const offsets = [
    [0, 0],
    [pitch / 2, rowH / 3],
    [pitch, (2 * rowH) / 3],
  ];
  const out = [];
  for (let layer = 0; out.length < max; layer++) {
    const y = r + layer * dy;
    if (y > JAR.height) break;
    const [ox, oz] = offsets[layer % 3];
    const pts = [];
    const n = Math.ceil(rc / pitch) + 2;
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const x = ox + i * pitch + (Math.abs(j) % 2) * (pitch / 2);
        const z = oz + j * rowH;
        if (x * x + z * z <= rc * rc) pts.push([x, y, z, Math.hypot(x, z) + rand() * 0.35]);
      }
    }
    pts.sort((a, b) => a[3] - b[3]);
    for (const p of pts) out.push([p[0], p[1], p[2]]);
  }
  return out.slice(0, max);
}

/**
 * The marbles to show for these lifetime counts: group ids in drop order (oldest first) and a
 * slot for each. The last `dynamic` of them are the ones that move; the rest are a still bed.
 */
export function heroMarbles(groupCounts, dynamic) {
  const ids = visibleMarbles(groupCounts, HERO_VISIBLE_MAX);
  const slots = packSlots3d(ids.length);
  const n = ids.length;
  const k = Math.min(n, dynamic);
  return { ids, slots, bed: n - k, n };
}

// ------------------------------------------------------------------ projection (for the picture)
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => {
  const l = Math.hypot(a[0], a[1], a[2]);
  return [a[0] / l, a[1] / l, a[2] / l];
};

/**
 * Projects scene points onto a picture `w` wide and `w / ASPECT` tall, with the same camera as
 * the 3D scene. Returns [x, y, depth, pixelsPerUnit] for each point.
 */
export function makeProjector(w = 500) {
  const h = w / ASPECT;
  const eye = CAMERA.position;
  const f = norm(sub(CAMERA.target, eye)); // forward
  const s = norm(cross(f, [0, 1, 0])); // right
  const u = cross(s, f); // up
  const t = Math.tan(((CAMERA.fov / 2) * Math.PI) / 180);
  return {
    w,
    h,
    project(p) {
      const v = sub(p, eye);
      const z = dot(v, f);
      const scale = h / 2 / (z * t);
      return [w / 2 + dot(v, s) * scale, h / 2 - dot(v, u) * scale, z, scale];
    },
  };
}

/** Colors of the marble groups, for code that can't read CSS variables (three.js). */
export const GROUP_INDEX = Object.fromEntries(MARBLE_GROUPS.map((g, i) => [g.id, i]));
