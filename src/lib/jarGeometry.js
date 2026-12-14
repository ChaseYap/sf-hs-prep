// Shared shape of the marble jar, in SVG viewBox units (300 x 360). The static SVG jar
// (JarArt) and the Matter.js jar (jarPhysics) both use these numbers, so they line up.
import { MARBLE_GROUPS } from '../config/exams.js';

export const VIEW_W = 300;
export const VIEW_H = 360;

/** About 80 marbles are drawn at most; the saved total keeps counting past that. */
export const JAR_VISIBLE_MAX = 80;

/** Marble radius. Each marble varies by about 10% around it. */
export const MARBLE_R = 10.5;

/** The inside of the glass: marbles stay between these walls, above the rounded base. */
export const INNER = { left: 50, right: 250, bottom: 324, top: 118, corner: 24 };

/** The jar outline: neck, shoulders, body and rounded base. */
export const BODY_PATH =
  'M104 40 L104 58 C104 74 44 80 44 112 L44 296 C44 318 58 330 80 330 L220 330 C242 330 256 318 256 296 L256 112 C256 80 196 74 196 58 L196 40 Z';

/** Seeded random, so the same counts always draw the same jar (no reshuffle on re-render). */
export function rng(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 2 ** 32;
  };
}

/** Hex-packed marble centers from the bottom up, inside the walls and the rounded base corners. */
export function packedSlots(r = MARBLE_R, top = INNER.top) {
  const out = [];
  const dy = r * Math.sqrt(3);
  const cornerY = INNER.bottom - INNER.corner;
  const lc = INNER.left + INNER.corner;
  const rc = INNER.right - INNER.corner;
  for (let row = 0; ; row++) {
    const cy = INNER.bottom - r - row * dy;
    if (cy - r < top) break;
    for (let cx = INNER.left + r + (row % 2) * r; cx <= INNER.right - r; cx += 2 * r) {
      if (cy > cornerY && (cx < lc || cx > rc)) {
        const ccx = cx < lc ? lc : rc;
        if (Math.hypot(cx - ccx, cy - cornerY) > INNER.corner - r + 1) continue;
      }
      out.push([cx, cy]);
    }
  }
  return out;
}

/** Largest-remainder split of `n` marbles across the groups, in proportion to their counts. */
export function apportion(counts, n) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return counts.map(() => 0);
  const exact = counts.map((c) => (c / total) * n);
  const base = exact.map(Math.floor);
  let left = n - base.reduce((a, b) => a + b, 0);
  exact
    .map((e, i) => [e - Math.floor(e), i])
    .sort((a, b) => b[0] - a[0])
    .forEach(([, i]) => {
      if (left > 0 && counts[i] > 0) {
        base[i]++;
        left--;
      }
    });
  return base;
}

export const groupTotal = (groupCounts) => MARBLE_GROUPS.reduce((t, g) => t + (groupCounts[g.id] || 0), 0);

/**
 * The marbles to draw for these lifetime counts: up to `max`, split in proportion, shuffled
 * with a seed taken from the total. Returns group ids, e.g. ['math', 'verbal', ...].
 */
export function visibleMarbles(groupCounts, max = JAR_VISIBLE_MAX) {
  const counts = MARBLE_GROUPS.map((g) => groupCounts[g.id] || 0);
  const total = counts.reduce((a, b) => a + b, 0);
  const per = apportion(counts, Math.min(total, max));
  const ids = MARBLE_GROUPS.flatMap((g, i) => Array(per[i]).fill(g.id));
  const rand = rng(total * 7919 + 17);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

/** `a + b` per group. */
export function addGroups(a, b) {
  return Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, (a[g.id] || 0) + (b?.[g.id] || 0)]));
}

/** `a - b` per group, never below zero. */
export function subtractGroups(a, b) {
  return Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, Math.max(0, (a[g.id] || 0) - (b?.[g.id] || 0))]));
}

/** Marbles per color group from saved per-section counts. */
export function groupCountsFrom(sectionMarbles) {
  return Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, g.sections.reduce((t, s) => t + (sectionMarbles[s] || 0), 0)]));
}
