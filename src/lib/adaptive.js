// Adaptive Star practice: the next question is harder after a right answer and easier after a
// miss. Levels are the bank's three difficulty tags (1 Standard, 2 Challenge, 3 Advanced); they
// are this app's levels, not Star scores. Pure module, so scripts can run it in Node.
import { ADAPTIVE_LEVELS, ADAPTIVE_SUBJECTS } from '../config/exams.js';
import { contentKey } from './items.js';

export const TOP_LEVEL = ADAPTIVE_LEVELS.length;
export const clampLevel = (n) => Math.max(1, Math.min(TOP_LEVEL, Math.round(n) || 1));
export const levelOf = (q) => ADAPTIVE_LEVELS.indexOf(q.difficulty) + 1; // 0 if untagged
export const levelName = (level) => ADAPTIVE_LEVELS[level - 1];
export const subjectById = (id) => ADAPTIVE_SUBJECTS.find((s) => s.id === id);

/** One step up after a right answer, one down after a miss, never past the ends. */
export const nextLevel = (level, correct) => clampLevel(level + (correct ? 1 : -1));

/** The subject's questions by level, counting each question once. */
export function subjectCounts(pool, subject) {
  const counts = Object.fromEntries(ADAPTIVE_LEVELS.map((_, i) => [i + 1, 0]));
  const seen = new Set();
  for (const q of pool) {
    const lv = levelOf(q);
    if (!lv || !subject.sections.includes(q.section)) continue;
    const k = contentKey(q);
    if (seen.has(k)) continue;
    seen.add(k);
    counts[lv]++;
  }
  return counts;
}

/**
 * The next question: one she hasn't seen this session (`used`: content keys) at `level`. If the
 * level has none left, the nearest level that has one, leaning the way she's heading (`lean`: +1
 * after a right answer, -1 after a miss). Sections take turns where they can. Null when the
 * subject has nothing left.
 */
export function pickAdaptive(pool, { subject, level, used, lastSection = null, lean = 0, random = Math.random }) {
  const fresh = pool.filter((q) => levelOf(q) > 0 && subject.sections.includes(q.section) && !used.has(contentKey(q)));
  if (!fresh.length) return null;
  const distance = (q) => {
    const d = levelOf(q) - level;
    return Math.abs(d) * 2 + (d !== 0 && Math.sign(d) !== Math.sign(lean || -1) ? 1 : 0);
  };
  const best = Math.min(...fresh.map(distance));
  let options = fresh.filter((q) => distance(q) === best);
  const otherSection = options.filter((q) => q.section !== lastSection);
  if (otherSection.length) options = otherSection;
  return options[Math.floor(random() * options.length)];
}
