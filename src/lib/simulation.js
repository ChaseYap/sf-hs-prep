// Full HSPT practice test: which questions go in each section, how long each section runs,
// and checking a test saved in this browser before it is resumed.
// Pure module (no Vite-only imports) so scripts can run it in Node.
import { EXAMS, simSectionMinutes } from '../config/exams.js';
import { contentKey, pickUnique } from './pick.js';

export const HSPT_SECTIONS = EXAMS.HSPT.sections;

/**
 * Per section: questions wanted (the HSPT's published count), unique questions the bank has, and the
 * time limit. A section the bank can't fill runs short, with its time cut in proportion (rounded
 * to 30 s, at least a minute), so the pace per question matches the HSPT's.
 */
export function simCoverage(pool, languageMinutes) {
  const have = {};
  const seen = new Set();
  for (const q of pool) {
    const k = contentKey(q);
    if (seen.has(k)) continue;
    seen.add(k);
    have[q.section] = (have[q.section] || 0) + 1;
  }
  return HSPT_SECTIONS.map((s) => {
    const n = Math.min(have[s.id] || 0, s.fullTest);
    const full = simSectionMinutes(s, languageMinutes) * 60;
    const seconds = n >= s.fullTest ? full : n ? Math.max(60, Math.round((full * n) / s.fullTest / 30) * 30) : 0;
    return { id: s.id, want: s.fullTest, have: n, short: n < s.fullTest, fullSeconds: full, seconds };
  });
}

/** Questions sharing a passage sit together, in the order their passages first came up. */
function groupByPassage(questions) {
  const groups = new Map();
  for (const q of questions) {
    const k = q.passage ? `p:${q.passage}` : `q:${q.id}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(q);
  }
  return [...groups.values()].flat();
}

/**
 * A test of the chosen sections, in test order. No question appears twice anywhere in it.
 * Returns { sections: [{ id, start, end, seconds, want }], questions }.
 */
export function planSimulation(pool, { sectionIds = HSPT_SECTIONS.map((s) => s.id), languageMinutes }) {
  const coverage = simCoverage(pool, languageMinutes);
  const taken = new Set();
  const sections = [];
  const questions = [];
  for (const c of coverage) {
    if (!sectionIds.includes(c.id) || !c.have) continue;
    const meta = HSPT_SECTIONS.find((s) => s.id === c.id);
    let picked = pickUnique(pool.filter((q) => q.section === c.id && !taken.has(contentKey(q))), c.want);
    if (meta.needsPassage) picked = groupByPassage(picked);
    picked.forEach((q) => taken.add(contentKey(q)));
    // Time follows what was actually picked (the same as coverage unless the pool changed).
    const seconds = picked.length >= c.want ? c.fullSeconds : Math.max(60, Math.round((c.fullSeconds * picked.length) / c.want / 30) * 30);
    sections.push({ id: c.id, start: questions.length, end: questions.length + picked.length, seconds, want: c.want });
    questions.push(...picked);
  }
  return { sections, questions };
}

const isCount = (n) => Number.isInteger(n) && n >= 0;

/** A question saved with a test in progress: enough shape to show and grade it. */
function isQuestion(q) {
  return (
    q && typeof q === 'object' && typeof q.id === 'string' && typeof q.prompt === 'string' &&
    HSPT_SECTIONS.some((s) => s.id === q.section) && Array.isArray(q.options) && q.options.length === 4 &&
    q.options.every((o) => typeof o === 'string') && Number.isInteger(q.correctIndex) && q.correctIndex >= 0 && q.correctIndex < 4
  );
}

/** Index → value maps saved as JSON objects; drops anything out of range. */
function indexMap(raw, total, ok) {
  const out = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    const i = Number(k);
    if (Number.isInteger(i) && i >= 0 && i < total && ok(v)) out[i] = v;
  }
  return out;
}

/**
 * Rebuilds a saved test in progress, or returns null if anything doesn't add up
 * (the two saved parts must come from the same test).
 */
export function restoreSimulation(savedQuestions, savedState) {
  const q = savedQuestions;
  const s = savedState;
  if (!q || !s || typeof q !== 'object' || typeof s !== 'object') return null;
  if (!isCount(q.startedAt) || q.startedAt !== s.startedAt) return null;
  if (!Array.isArray(q.questions) || !q.questions.length || !q.questions.every(isQuestion)) return null;
  if (!Array.isArray(q.sections) || !q.sections.length) return null;
  const total = q.questions.length;
  let at = 0;
  for (const sec of q.sections) {
    if (!sec || sec.start !== at || !isCount(sec.end) || sec.end <= sec.start || !isCount(sec.seconds) || !isCount(sec.want)) return null;
    if (!HSPT_SECTIONS.some((h) => h.id === sec.id)) return null;
    at = sec.end;
  }
  if (at !== total) return null;
  if (!['RUNNING', 'BREAK'].includes(s.status) || !isCount(s.sIdx) || s.sIdx >= q.sections.length) return null;
  const sec = q.sections[s.sIdx];
  const idx = isCount(s.idx) && s.idx >= sec.start && s.idx < sec.end ? s.idx : sec.start;
  const used = Array.isArray(s.used) ? q.sections.map((_, i) => (isCount(s.used[i]) ? s.used[i] : 0)) : q.sections.map(() => 0);
  return {
    status: s.status,
    startedAt: q.startedAt,
    sections: q.sections.map(({ id, start, end, seconds, want }) => ({ id, start, end, seconds, want })),
    questions: q.questions,
    sIdx: s.sIdx,
    idx,
    answers: indexMap(s.answers, total, (v) => Number.isInteger(v) && v >= 0 && v < 4),
    timeSpent: indexMap(s.timeSpent, total, isCount),
    secondsLeft: isCount(s.secondsLeft) ? Math.min(s.secondsLeft, sec.seconds) : sec.seconds,
    used,
    meta: { simulated: s.meta?.simulated === true },
  };
}
