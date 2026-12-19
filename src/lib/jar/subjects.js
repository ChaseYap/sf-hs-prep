// Which subject each marble in the jar stands for, and its color. Five subjects across both
// tracks: Star's two reading sections count as Reading and its two math sections as Math.
//
// Saved progress keeps right answers per section, plus (from the jar's second version on) the
// subjects of the latest right answers in order (`jarLog`, one letter each), so the jar can show
// its marbles in the order she earned them. Right answers saved before the log existed are filled
// in from the per-section counts.
import { CAPACITY } from './jarShape.js';

export const SUBJECTS = [
  { key: 'V', name: 'Verbal', sections: ['Verbal Skills'] },
  { key: 'Q', name: 'Quantitative', sections: ['Quantitative Skills'] },
  { key: 'R', name: 'Reading', sections: ['Reading', 'Star Reading: Vocab in Context', 'Star Reading: Inference & Craft'] },
  { key: 'M', name: 'Math', sections: ['Mathematics', 'Star Math: Algebra & Functions', 'Star Math: Geometry & Data'] },
  { key: 'L', name: 'Language', sections: ['Language'] },
];
export const SUBJECT_KEYS = SUBJECTS.map((s) => s.key).join('');
const BY_SECTION = new Map(SUBJECTS.flatMap((s) => s.sections.map((sec) => [sec, s.key])));
/** The subjects each track practices, in the order the key under the jar lists them. */
export const TRACK_SUBJECTS = { HSPT: ['V', 'Q', 'R', 'M', 'L'], STAR: ['R', 'M'] };

/** A section's subject letter, or '' for an unknown section. */
export const subjectOf = (section) => BY_SECTION.get(section) || '';
export const subjectIndex = (key) => Math.max(0, SUBJECT_KEYS.indexOf(key));
/** The log keeps a jar and a half of letters: enough for the current jar at any count. */
export const JAR_LOG_MAX = 60;

/** Appends right answers' subjects (section names) to the saved log, trimmed to JAR_LOG_MAX. */
export function appendJarLog(log, sections) {
  const add = sections.map(subjectOf).join('');
  return add ? (log + add).slice(-JAR_LOG_MAX) : log;
}

/** A saved log, cleaned: subject letters only, at most JAR_LOG_MAX. */
export const sanitizeJarLog = (raw) => (typeof raw === 'string' ? raw.replace(new RegExp(`[^${SUBJECT_KEYS}]`, 'g'), '').slice(-JAR_LOG_MAX) : '');

/**
 * The subjects of the marbles in the current jar, oldest first, for `total` right answers in all:
 * the latest letters of the log, and for answers older than the log, letters drawn from the
 * per-section counts in proportion, interleaved. `extra` letters come after (the dev HUD's test
 * marbles): test marble t takes testLog[t] when the HUD chose its subject, else cycles.
 */
export function jarSubjects(total, log, counts, extra = 0, testLog = '') {
  const all = total + extra;
  const n = all <= 0 ? 0 : ((all - 1) % CAPACITY) + 1;
  const real = Math.max(0, n - Math.max(0, extra));
  const fromLog = log.slice(-Math.min(real, log.length));
  const missing = real - fromLog.length;
  const old = [];
  if (missing > 0) {
    // What the counts hold beyond the logged letters, per subject.
    const left = Object.fromEntries(SUBJECTS.map((s) => [s.key, 0]));
    for (const [sec, c] of Object.entries(counts || {})) {
      const k = subjectOf(sec);
      if (k) left[k] += c;
    }
    for (const ch of log) if (left[ch] > 0) left[ch]--;
    const sum = Object.values(left).reduce((a, b) => a + b, 0);
    // Even spreading: each step takes the subject furthest behind its share.
    const taken = Object.fromEntries(SUBJECTS.map((s) => [s.key, 0]));
    for (let i = 0; i < missing; i++) {
      let best = 'R';
      let gap = -Infinity;
      for (const s of SUBJECTS) {
        const share = sum > 0 ? left[s.key] / sum : 1 / SUBJECTS.length;
        const g = share * (i + 1) - taken[s.key];
        if (g > gap) {
          gap = g;
          best = s.key;
        }
      }
      taken[best]++;
      old.push(best);
    }
  }
  const test = [];
  for (let i = real; i < n; i++) {
    const t = all - n + i - total; // which test marble this is, from 0
    const chosen = t >= 0 ? testLog[t] : '';
    test.push(chosen && SUBJECT_KEYS.includes(chosen) ? chosen : SUBJECT_KEYS[(i * 3 + 1) % SUBJECT_KEYS.length]);
  }
  return [...old, ...fromLog, ...test];
}
