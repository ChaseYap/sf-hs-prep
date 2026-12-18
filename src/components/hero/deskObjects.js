import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * The hero's objects: what is on a desk the night before a test. Pencils and erasers (Practice),
 * a sand timer (Sprint), index cards (Custom test), a workbook and an answer sheet (Full test),
 * and a little bar chart (Progress). See deskLinks.js for which screen each one opens.
 *
 * Each object is one merged geometry with its colors baked into vertex colors, so it draws in one
 * call with one shared matte material, however many parts it has. Shapes are built in the body's
 * own frame; the colliders in DeskScene use the same frame and the dimensions in SHAPES.
 *
 * Tones come from the page's tokens (readPalette in DeskScene): dark and mid from the espresso
 * scale, light from bone, and the accent, kept for a few featured pieces.
 */

/** @typedef {'dark' | 'mid' | 'light' | 'accent'} Tone */
/** @typedef {'pencil' | 'eraser' | 'timer' | 'card' | 'sheet' | 'book' | 'chart'} Kind */

/** Dimensions shared by the meshes and the colliders. */
export const SHAPES = {
  /** Hexagonal body along x: eraser end at -x, point at +x. r is the hexagon's corner radius. */
  pencil: { r: 0.08, bodyX0: -0.6, bodyX1: 0.6, tipX: 0.88, ferruleX: -0.72, endX: -0.86 },
  /** A block with a paper sleeve round its middle. */
  eraser: { hx: 0.32, hy: 0.11, hz: 0.19, sleeve: 0.2 },
  /** Axis along y: two end plates, three posts, the glass between. */
  timer: { plateR: 0.27, plateH: 0.05, plateY: 0.42, postR: 0.022, postAt: 0.235 },
  card: { hx: 0.475, hy: 0.011, hz: 0.31 },
  /** A bubble answer sheet. */
  sheet: { hx: 0.6, hy: 0.01, hz: 0.425 },
  /** Covers top and bottom, spine at -x, pages showing on the other three sides. */
  book: { hx: 0.5, hy: 0.086, hz: 0.36 },
  /** A base with three bars standing on it: low and broad, so it lands upright and stays that way. */
  chart: { hx: 0.45, baseHy: 0.05, hz: 0.3, barHx: 0.1, barHz: 0.15, bars: [0.2, 0.33, 0.48], barX: [-0.27, 0, 0.27] },
};

/** Half the longest dimension, used to keep spawn points clear of the walls. */
export function extentOf(kind, size = 1) {
  const base = { pencil: 0.88, eraser: 0.38, timer: 0.5, card: 0.565, sheet: 0.73, book: 0.62, chart: 0.54 }[kind];
  return base * size;
}

const at = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().compose(
    new THREE.Vector3(x, y, z),
    new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
    new THREE.Vector3(1, 1, 1),
  );

/* One part: non-indexed, no uv, moved into place, painted one color. */
function part(g, color, m) {
  const p = g.index ? g.toNonIndexed() : g;
  if (p !== g) g.dispose();
  p.deleteAttribute('uv');
  if (m) p.applyMatrix4(m);
  const n = p.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    c[i * 3] = color.r;
    c[i * 3 + 1] = color.g;
    c[i * 3 + 2] = color.b;
  }
  p.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return p;
}

function merge(parts) {
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  if (!g) throw new Error('deskObjects: parts did not merge');
  g.computeBoundingSphere();
  return g;
}

/* The pencil's body: a hexagonal prism along x. */
const pencilBody = () => {
  const s = SHAPES.pencil;
  return [new THREE.CylinderGeometry(s.r, s.r, s.bodyX1 - s.bodyX0, 6), at((s.bodyX0 + s.bodyX1) / 2, 0, 0, 0, 0, -Math.PI / 2)];
};

/**
 * Points for the pencil's convex-hull collider: the hexagon's corners at both ends of the body
 * (taken from the mesh's own geometry, so the flats line up) out to the eraser end, plus the point.
 */
export function pencilHull(size = 1) {
  const s = SHAPES.pencil;
  const [g, m] = pencilBody();
  g.applyMatrix4(m);
  const pos = g.attributes.position;
  const pts = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (Math.hypot(y, z) < s.r * 0.8) continue; // cap centres
    pts.push((x < 0 ? s.endX : s.bodyX1) * size, y * size, z * size);
  }
  g.dispose();
  pts.push(s.tipX * size, 0, 0);
  return new Float32Array(pts);
}

/** Hourglass profile (radius, y) for the lower half; the top half mirrors it. */
const BULB = [
  [0.001, -0.39],
  [0.11, -0.378],
  [0.18, -0.33],
  [0.2, -0.25],
  [0.185, -0.16],
  [0.12, -0.08],
  [0.05, -0.025],
  [0.038, 0],
];

/** `size` scales the whole object (the desktop stage uses larger pieces). */
export function buildShape(kind, tone, palette, size = 1) {
  const g = buildBase(kind, tone, palette);
  if (size !== 1) {
    g.scale(size, size, size);
    g.computeBoundingSphere();
  }
  return g;
}

function buildBase(kind, tone, palette) {
  const col = (t) => new THREE.Color(palette[t]);
  const dark = col('dark');
  const mid = col('mid');
  const light = col('light');
  const accent = col('accent');
  const body = col(tone);
  // Marks drawn on a body: dark on light, light on everything else.
  const mark = tone === 'light' ? mid : light;

  switch (kind) {
    case 'pencil': {
      const s = SHAPES.pencil;
      const [bodyGeo, bodyAt] = pencilBody();
      const tipLen = s.tipX - s.bodyX1;
      const lead = 0.07;
      return merge([
        part(bodyGeo, body, bodyAt),
        // Sharpened wood, then the graphite point.
        part(new THREE.CylinderGeometry(0.001, s.r, tipLen, 6), tone === 'light' ? mid : light, at(s.bodyX1 + tipLen / 2, 0, 0, 0, 0, -Math.PI / 2)),
        part(new THREE.CylinderGeometry(0.001, (s.r * lead) / tipLen + 0.002, lead, 6), dark, at(s.tipX - lead / 2 + 0.002, 0, 0, 0, 0, -Math.PI / 2)),
        // Metal ferrule with two crimped rings, then the eraser.
        part(new THREE.CylinderGeometry(s.r * 1.04, s.r * 1.04, s.bodyX0 - s.ferruleX, 18), mid, at((s.bodyX0 + s.ferruleX) / 2, 0, 0, 0, 0, Math.PI / 2)),
        part(new THREE.CylinderGeometry(s.r * 1.08, s.r * 1.08, 0.014, 18), dark, at(s.bodyX0 - 0.03, 0, 0, 0, 0, Math.PI / 2)),
        part(new THREE.CylinderGeometry(s.r * 1.08, s.r * 1.08, 0.014, 18), dark, at(s.ferruleX + 0.03, 0, 0, 0, 0, Math.PI / 2)),
        part(new THREE.CylinderGeometry(s.r * 0.95, s.r * 0.95, s.ferruleX - s.endX, 18), tone === 'dark' ? light : dark, at((s.ferruleX + s.endX) / 2, 0, 0, 0, 0, Math.PI / 2)),
      ]);
    }
    case 'eraser': {
      const s = SHAPES.eraser;
      const sleeve = tone === 'light' ? dark : light;
      return merge([
        part(new RoundedBoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2, 3, 0.05), body, at()),
        part(new THREE.BoxGeometry(s.sleeve * 2, s.hy * 2 + 0.012, s.hz * 2 + 0.012), sleeve, at(0.06)),
      ]);
    }
    case 'timer': {
      const s = SHAPES.timer;
      const frame = tone === 'light' ? mid : body;
      const lower = BULB.map(([r, y]) => new THREE.Vector2(r, y));
      const upper = BULB.slice()
        .reverse()
        .map(([r, y]) => new THREE.Vector2(r, -y));
      // The sand fills the lower bulb (in the accent: the timer is a featured piece); the rest is glass.
      const sandTop = 4;
      const parts = [
        part(new THREE.LatheGeometry(lower.slice(0, sandTop + 1), 22), accent, at()),
        part(new THREE.LatheGeometry(lower.slice(sandTop), 22), light, at()),
        part(new THREE.LatheGeometry(upper, 22), light, at()),
      ];
      for (const y of [-s.plateY, s.plateY]) parts.push(part(new THREE.CylinderGeometry(s.plateR, s.plateR, s.plateH, 28), frame, at(0, y, 0)));
      for (let k = 0; k < 3; k++) {
        const a = (k / 3) * Math.PI * 2 + Math.PI / 6;
        parts.push(part(new THREE.CylinderGeometry(s.postR, s.postR, s.plateY * 2, 10), frame, at(Math.cos(a) * s.postAt, 0, Math.sin(a) * s.postAt)));
      }
      return merge(parts);
    }
    case 'card': {
      const s = SHAPES.card;
      const parts = [part(new RoundedBoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2, 1, 0.008), body, at())];
      // Ruled lines on both faces, so it reads as an index card whichever way up it lands. The
      // heading line is darker.
      for (const face of [1, -1]) {
        const y = face * (s.hy + 0.002);
        parts.push(part(new THREE.BoxGeometry(s.hx * 1.8, 0.004, 0.018), tone === 'light' ? dark : mark, at(0, y, -s.hz + 0.15)));
        for (let i = 0; i < 4; i++) parts.push(part(new THREE.BoxGeometry(s.hx * 1.8, 0.004, 0.01), mark, at(0, y, -s.hz + 0.27 + i * 0.1)));
      }
      return merge(parts);
    }
    case 'sheet': {
      const s = SHAPES.sheet;
      const parts = [part(new THREE.BoxGeometry(s.hx * 2, s.hy * 2, s.hz * 2), body, at())];
      // Bubbles in four columns of eight, a few filled in, and the timing marks down one edge.
      const filled = new Set([1, 6, 10, 13, 19, 22, 24, 31]);
      for (const face of [1, -1]) {
        const y = face * (s.hy + 0.002);
        for (let c = 0; c < 4; c++) {
          for (let r = 0; r < 8; r++) {
            const i = c * 8 + r;
            parts.push(part(new THREE.CylinderGeometry(0.03, 0.03, 0.004, 14), filled.has(i) ? dark : mid, at(-0.36 + c * 0.24, y, -0.3 + r * 0.085)));
          }
        }
        for (let r = 0; r < 8; r++) parts.push(part(new THREE.BoxGeometry(0.07, 0.004, 0.026), dark, at(s.hx - 0.07, y, -0.3 + r * 0.085)));
      }
      return merge(parts);
    }
    case 'book': {
      const s = SHAPES.book;
      const cover = 0.012;
      const parts = [
        // The page block, set in from the covers on three sides.
        part(new THREE.BoxGeometry(s.hx * 2 - 0.05, s.hy * 2 - cover * 2, s.hz * 2 - 0.03), tone === 'light' ? col('light').lerp(mid, 0.25) : light, at(0.012)),
        part(new RoundedBoxGeometry(s.hx * 2, cover * 2, s.hz * 2, 1, 0.006), body, at(0, s.hy - cover)),
        part(new RoundedBoxGeometry(s.hx * 2, cover * 2, s.hz * 2, 1, 0.006), body, at(0, -s.hy + cover)),
        part(new RoundedBoxGeometry(0.03, s.hy * 2, s.hz * 2, 1, 0.01), body, at(-s.hx + 0.015)),
      ];
      // A title panel on both covers.
      for (const face of [1, -1]) parts.push(part(new THREE.BoxGeometry(0.42, 0.004, 0.16), mark, at(0.04, face * (s.hy + 0.002), -0.06)));
      return merge(parts);
    }
    case 'chart': {
      const s = SHAPES.chart;
      const parts = [part(new RoundedBoxGeometry(s.hx * 2, s.baseHy * 2, s.hz * 2, 2, 0.02), body, at())];
      // Rising bars, set apart from the base; the tallest is the accent, the one highlight on the piece.
      s.bars.forEach((h, i) => {
        const c = i === 2 ? accent : i === 1 ? mid : tone === 'dark' ? light : dark;
        parts.push(part(new RoundedBoxGeometry(s.barHx * 2, h, s.barHz * 2, 2, 0.02), c, at(s.barX[i], s.baseHy + h / 2)));
      });
      return merge(parts);
    }
    default:
      throw new Error(`deskObjects: unknown kind ${kind}`);
  }
}
