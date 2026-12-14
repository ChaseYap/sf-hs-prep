import { shuffleArray } from './random.js';
import { contentKey } from './items.js';

export { contentKey };

/** Up to `count` questions from `pool`, random order, never the same content twice. */
export function pickUnique(pool, count) {
  const seen = new Set();
  const out = [];
  for (const q of shuffleArray(pool)) {
    const k = contentKey(q);
    if (seen.has(k)) continue;
    seen.add(k);
    out.push(q);
    if (out.length === count) break;
  }
  return out;
}

/**
 * Up to `count` unique questions spread evenly across `sections` (round-robin),
 * then shuffled so sections are mixed.
 */
export function pickBalanced(pool, sections, count) {
  const buckets = sections.map((sec) => pickUnique(pool.filter((q) => q.section === sec), count));
  const seen = new Set();
  const out = [];
  let added = true;
  while (out.length < count && added) {
    added = false;
    for (const bucket of buckets) {
      while (bucket.length) {
        const q = bucket.shift();
        const k = contentKey(q);
        if (seen.has(k)) continue;
        seen.add(k);
        out.push(q);
        added = true;
        break;
      }
      if (out.length === count) break;
    }
  }
  return shuffleArray(out);
}
