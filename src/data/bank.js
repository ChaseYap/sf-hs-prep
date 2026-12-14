// Builds the question bank: built-in practice items + freshly generated math items,
// then (in the app) imported and AI-generated items on top. Every question is unique:
// no padding, so nothing repeats inside a sprint, custom test or simulation.
// Pure module (no Vite-only imports) so scripts/check-bank.mjs can run it in Node.
import { contentKey, validateItem, withShuffledOptions } from '../lib/items.js';
import { GENERATORS, TEMPLATES } from './generators.js';

/** Generated questions per math section on each build (≥ the full HSPT section lengths of 52 and 64). */
export const GENERATED_PER_SECTION = {
  'Quantitative Skills': 60,
  Mathematics: 70,
  'Star Math: Algebra & Functions': 50,
  'Star Math: Geometry & Data': 50,
};

let generatedCount = 0;

/** Built-in items, validated exactly like an import. A broken one is skipped and logged, never shown. */
export function loadPracticeItems(rawList) {
  const out = [];
  for (const raw of rawList) {
    const { item, errors } = validateItem(raw, { id: raw?.id, origin: 'practice', requireExplanation: true });
    if (item) out.push(item);
    else console.error(`Built-in question ${raw?.id ?? '?'} skipped: ${errors.join('; ')}`);
  }
  return out;
}

/** Up to `count` new, unique generated questions for one section (templates taken in turn for variety). */
export function generateSectionItems(section, count, takenKeys = new Set()) {
  const names = GENERATORS[section] || [];
  const out = [];
  if (!names.length) return out;
  const keys = new Set(takenKeys);
  let turn = Math.floor(Math.random() * names.length);
  for (let attempts = 0; out.length < count && attempts < count * 25; attempts++) {
    const name = names[turn++ % names.length];
    const raw = TEMPLATES[name]();
    if (!raw) continue;
    const { item } = validateItem(raw, { id: `gen-${++generatedCount}`, origin: 'practice', requireExplanation: true });
    if (!item) continue; // check-bank makes sure templates never produce invalid items
    const key = contentKey(item);
    if (keys.has(key)) continue;
    keys.add(key);
    out.push({ ...item, template: name });
  }
  return out;
}

/** Built-in + generated practice questions, options shuffled where their order doesn't matter. */
export function buildPracticeBank(rawList) {
  const fixed = loadPracticeItems(rawList);
  const keys = new Set(fixed.map(contentKey));
  const generated = Object.entries(GENERATED_PER_SECTION).flatMap(([section, n]) => generateSectionItems(section, n, keys));
  return [...fixed, ...generated].map(withShuffledOptions);
}

// Random but stable order: each question keeps the random rank it got the first time it was seen,
// so importing or adding AI questions slots them in without reshuffling everything else.
const RANK = new WeakMap();
function rankOf(q) {
  let r = RANK.get(q);
  if (r === undefined) {
    r = Math.random();
    RANK.set(q, r);
  }
  return r;
}

/** All sources → { HSPT: [...], STAR: [...] }; the first copy wins if two sources share a question. */
export function composeBank(...lists) {
  const seen = new Set();
  const byExam = { HSPT: [], STAR: [] };
  for (const list of lists) {
    for (const q of list) {
      const key = contentKey(q);
      if (seen.has(key) || !byExam[q.exam]) continue;
      seen.add(key);
      byExam[q.exam].push(q);
    }
  }
  const order = (a, b) => rankOf(a) - rankOf(b);
  return { HSPT: byExam.HSPT.sort(order), STAR: byExam.STAR.sort(order) };
}
