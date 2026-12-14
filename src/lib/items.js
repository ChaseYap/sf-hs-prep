// One question format for every source: the built-in practice set, imported files and Gemini.
// The import screen, the AI parsers, the bank builder and scripts/check-bank.mjs all use
// validateItem(), so a question that passes here is safe to show anywhere in the app.
//
// {
//   "section":      "Mathematics",            exact section name (see EXAMS), decides HSPT vs Star
//   "difficulty":   "Standard" | "Challenge" | "Advanced"
//   "passage":      "..." | null              required for Reading / Star Reading sections
//   "prompt":       "..."
//   "options":      ["...", "...", "...", "..."]   exactly 4, all different
//   "correctIndex": 0 | 1 | 2 | 3             0 = first option
//   "explanation":  "..."
//   "source":       "..."                     optional note, e.g. where an imported set came from
//   "keepOrder":    true                      optional: never shuffle the options
// }
import { EXAMS, SECTION_ALIASES } from '../config/exams.js';
import { shuffleArray } from './random.js';

/** The only three labels a question can carry (brief 12.5). */
export const ORIGINS = {
  practice: 'Practice (original)',
  ai: 'AI-generated',
  imported: 'Imported',
};
export const ORIGIN_IDS = Object.keys(ORIGINS);

/** The explanation to show; imported questions are allowed to come without one. */
export const explanationOf = (q) => q.explanation || 'No explanation came with this imported question.';

export const DIFFICULTY_LEVELS = ['Standard', 'Challenge', 'Advanced'];
const DIFFICULTY_ALIASES = { easy: 'Standard', medium: 'Challenge', hard: 'Advanced' };

const LIMITS = { prompt: 1500, passage: 6000, option: 400, explanation: 3000, source: 120 };

// ------------------------------------------------------------------ sections
const SECTION_INDEX = new Map();
for (const exam of Object.values(EXAMS)) {
  for (const s of exam.sections) SECTION_INDEX.set(s.id.toLowerCase(), { exam: exam.id, section: s });
}

/** "reading comprehension" → { exam: 'HSPT', section: { id: 'Reading', ... } }, or null. */
export function resolveSection(name) {
  if (typeof name !== 'string') return null;
  const key = name.trim().replace(/\s+/g, ' ').toLowerCase();
  const alias = SECTION_ALIASES[key];
  return SECTION_INDEX.get(alias ? alias.toLowerCase() : key) || null;
}

export const ALL_SECTION_NAMES = Object.values(EXAMS).flatMap((e) => e.sections.map((s) => s.id));

// ------------------------------------------------------------------ text helpers
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

function cleanText(v) {
  return String(v).replace(/\r\n?/g, '\n').replace(CONTROL_CHARS, '').trim();
}

const norm = (s) => cleanText(s).replace(/\*\*/g, '').replace(/\s+/g, ' ').toLowerCase();
// Options stay case- and punctuation-sensitive: capitalization items differ only in those.
const normOption = (s) => cleanText(s).replace(/\s+/g, ' ');

/**
 * Same passage + prompt + set of options = same question, whatever its id or option order.
 * (Options are part of it because many items share a prompt, e.g. "Which word does NOT belong?")
 */
export function contentKey(q) {
  const opts = (q.options || []).map(normOption).sort().join('\u0001');
  return `${norm(q.passage || '')}\u0000${norm(q.prompt)}\u0000${opts}`;
}

const snippet = (s, n = 48) => {
  const t = String(s).replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
};

// Text that means "nothing real was written here". Never shown to the student.
const PLACEHOLDER = [
  /^(option|choice|answer)\s*[a-d1-4]?$/i,
  /\(alt\s*\d+\)/i,
  /^(n\/?a|tbd|todo|placeholder|\.{3}|…|-+|\?+)$/i,
  /lorem ipsum/i,
  /prompt unavailable/i,
];
const isPlaceholder = (s) => PLACEHOLDER.some((re) => re.test(s));

// "A) Paris", "(b) Paris", "C. Paris" → "Paris", but only when all four carry A–D in order.
const LETTER_PREFIX = /^\(?([A-Da-d])[).:\]]\s+/;
function stripLetterPrefixes(options) {
  const letters = options.map((o) => (o.match(LETTER_PREFIX) || [])[1]?.toUpperCase());
  if (letters.join('') !== 'ABCD') return options;
  return options.map((o) => o.replace(LETTER_PREFIX, ''));
}

/** Options whose meaning depends on their position (e.g. Language items whose D is "No mistakes"). */
export function isOrderDependent(options) {
  return options.some((o) => /\b(no mistakes?|none of (the|these)|all of (the|these)|both [a-d] and [a-d]|neither [a-d])\b/i.test(o));
}

// ------------------------------------------------------------------ validation
/**
 * Checks one raw question. Returns { item, errors }: item is null when errors is not empty.
 * opts.exam / opts.allowedSections narrow which sections are accepted.
 * opts.requireExplanation: AI items must explain themselves; imported ones may not.
 */
export function validateItem(raw, { id, origin = 'imported', exam = null, allowedSections = null, requireExplanation = false } = {}) {
  const errors = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { item: null, errors: ['is not a question object: expected { "section": ..., "prompt": ..., ... }'] };
  }

  // section → which track it belongs to
  let section = null;
  let itemExam = null;
  if (raw.section === undefined || raw.section === null || raw.section === '') {
    errors.push('"section" is missing');
  } else {
    const found = resolveSection(raw.section);
    if (!found) errors.push(`"section" "${snippet(raw.section, 40)}" is not a section name this app knows`);
    else if (exam && found.exam !== exam) errors.push(`"section" "${found.section.id}" is a ${EXAMS[found.exam].label} section, not ${EXAMS[exam].label}`);
    else if (allowedSections && !allowedSections.includes(found.section.id)) errors.push(`"section" "${found.section.id}" was not one of the requested topics`);
    else {
      section = found.section;
      itemExam = found.exam;
    }
  }

  // difficulty
  let difficulty = null;
  if (typeof raw.difficulty !== 'string' || !raw.difficulty.trim()) {
    errors.push('"difficulty" is missing (use "Standard", "Challenge" or "Advanced")');
  } else {
    const d = raw.difficulty.trim().toLowerCase();
    difficulty = DIFFICULTY_LEVELS.find((l) => l.toLowerCase() === d) || DIFFICULTY_ALIASES[d] || null;
    if (!difficulty) errors.push(`"difficulty" "${snippet(raw.difficulty, 20)}" must be "Standard", "Challenge" or "Advanced"`);
  }

  // prompt
  let prompt = '';
  if (typeof raw.prompt !== 'string' || !cleanText(raw.prompt)) errors.push('"prompt" is missing or empty');
  else {
    prompt = cleanText(raw.prompt);
    if (prompt.length > LIMITS.prompt) errors.push(`"prompt" is too long (${prompt.length} characters, max ${LIMITS.prompt})`);
    if (isPlaceholder(prompt)) errors.push('"prompt" is a placeholder, not a real question');
  }

  // passage
  let passage = null;
  if (raw.passage !== undefined && raw.passage !== null) {
    if (typeof raw.passage !== 'string') errors.push('"passage" must be text or null');
    else if (cleanText(raw.passage)) {
      passage = cleanText(raw.passage);
      if (passage.length > LIMITS.passage) errors.push(`"passage" is too long (${passage.length} characters, max ${LIMITS.passage})`);
    }
  }
  if (section?.needsPassage && !passage) errors.push(`"passage" is required for ${section.id} questions`);
  if (passage && /\bbold/i.test(prompt) && !/\*\*[^*]+\*\*/.test(passage)) {
    errors.push('the prompt asks about a bolded word, so mark it in "passage" with **double asterisks**');
  }

  // options
  let options = [];
  if (!Array.isArray(raw.options)) {
    errors.push('"options" must be a list of 4 answers');
  } else if (raw.options.length !== 4) {
    errors.push(`"options" must have exactly 4 answers (found ${raw.options.length})`);
  } else {
    const bad = raw.options.findIndex((o) => !(typeof o === 'string' || (typeof o === 'number' && Number.isFinite(o))));
    if (bad !== -1) errors.push(`option ${bad + 1} must be text`);
    else {
      options = stripLetterPrefixes(raw.options.map(cleanText));
      options.forEach((o, i) => {
        if (!o) errors.push(`option ${i + 1} is empty`);
        else if (o.length > LIMITS.option) errors.push(`option ${i + 1} is too long (max ${LIMITS.option} characters)`);
        else if (isPlaceholder(o)) errors.push(`option ${i + 1} ("${snippet(o, 20)}") is a placeholder, not a real answer`);
      });
      const seen = new Map();
      options.forEach((o, i) => {
        const k = normOption(o);
        if (!k) return;
        if (seen.has(k)) errors.push(`options ${seen.get(k) + 1} and ${i + 1} are the same answer`);
        else seen.set(k, i);
      });
    }
  }

  // correctIndex
  const ci = raw.correctIndex;
  if (ci === undefined || ci === null) errors.push('"correctIndex" is missing (0 = first option ... 3 = last)');
  else if (!Number.isInteger(ci) || ci < 0 || ci > 3) {
    errors.push(`"correctIndex" must be a whole number 0, 1, 2 or 3 (found ${snippet(JSON.stringify(ci), 12)})`);
  }

  // explanation
  let explanation = '';
  if (raw.explanation !== undefined && raw.explanation !== null) {
    if (typeof raw.explanation !== 'string') errors.push('"explanation" must be text');
    else {
      explanation = cleanText(raw.explanation);
      if (explanation.length > LIMITS.explanation) errors.push(`"explanation" is too long (max ${LIMITS.explanation} characters)`);
      if (explanation && isPlaceholder(explanation)) errors.push('"explanation" is a placeholder');
    }
  }
  if (requireExplanation && !explanation) errors.push('"explanation" is missing');

  // optional fields
  let sourceNote = '';
  if (raw.source !== undefined && raw.source !== null) {
    if (typeof raw.source !== 'string') errors.push('"source" must be text');
    else sourceNote = cleanText(raw.source).slice(0, LIMITS.source);
  }
  if (raw.keepOrder !== undefined && typeof raw.keepOrder !== 'boolean') errors.push('"keepOrder" must be true or false');

  if (errors.length) return { item: null, errors };
  return {
    errors,
    item: {
      id: id ?? raw.id,
      exam: itemExam,
      section: section.id,
      difficulty,
      origin,
      sourceNote,
      passage,
      prompt,
      options,
      correctIndex: ci,
      explanation,
      keepOrder: raw.keepOrder === true,
    },
  };
}

/** Shuffles the options (and moves correctIndex with them) unless their order matters. */
export function withShuffledOptions(item) {
  if (item.keepOrder || isOrderDependent(item.options)) return item;
  const order = shuffleArray([0, 1, 2, 3]);
  return { ...item, options: order.map((i) => item.options[i]), correctIndex: order.indexOf(item.correctIndex) };
}

/** Human label for an error list entry: Question 4 ("Which word most nearly…") */
export function questionLabel(n, raw) {
  const p = raw && typeof raw === 'object' && typeof raw.prompt === 'string' ? raw.prompt : '';
  return p.trim() ? `Question ${n} ("${snippet(p, 44)}")` : `Question ${n}`;
}

/**
 * Validates a list. Questions that repeat each other or anything in `existingKeys` are skipped.
 * Returns { items, problems: [{ label, errors }], duplicates: [label] }.
 */
export function validateList(list, { idFor, existingKeys = new Set(), ...opts } = {}) {
  const items = [];
  const problems = [];
  const duplicates = [];
  const seen = new Set(existingKeys);
  list.forEach((raw, i) => {
    const label = questionLabel(i + 1, raw);
    const { item, errors } = validateItem(raw, { ...opts, id: idFor ? idFor(i) : undefined });
    if (!item) {
      problems.push({ label, errors });
      return;
    }
    const key = contentKey(item);
    if (seen.has(key)) {
      duplicates.push(label);
      return;
    }
    seen.add(key);
    items.push(item);
  });
  return { items, problems, duplicates };
}

// ------------------------------------------------------------------ JSON text
/**
 * Line/column of a JSON.parse failure, counted in the text as she typed it
 * (`offset` = where the parsed part starts, after a stripped code fence or blank lines).
 */
function describeJsonError(err, full, offset) {
  const msg = String(err.message || err);
  const pos = msg.match(/position (\d+)/i);
  if (pos) {
    const before = full.slice(0, offset + Number(pos[1]));
    return `line ${before.split('\n').length}, column ${before.length - before.lastIndexOf('\n')}`;
  }
  const lc = msg.match(/line (\d+) column (\d+)/i);
  if (!lc) return '';
  const skipped = full.slice(0, offset).split('\n').length - 1;
  return `line ${Number(lc[1]) + skipped}, column ${lc[2]}`;
}

/**
 * Parses pasted or uploaded text. Accepts [ {...}, ... ] or { "questions": [ ... ] }.
 * Returns { list } or { error } with a message a student can act on.
 */
export function parseQuestionsJson(text) {
  const full = String(text || '');
  // Only a prefix and suffix are removed, so `t` is still a piece of `full`.
  const t = full
    .replace(/^﻿/, '')
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/, '');
  if (!t) return { error: 'Paste some JSON or choose a file first.' };
  let data;
  try {
    data = JSON.parse(t);
  } catch (err) {
    const where = describeJsonError(err, full, full.indexOf(t));
    return {
      error: `This isn't valid JSON${where ? ` (problem near ${where})` : ''}. Check for a missing comma, quote or bracket.`,
    };
  }
  const list = Array.isArray(data) ? data : Array.isArray(data?.questions) ? data.questions : null;
  if (!list) return { error: 'The JSON must be a list of questions: [ { ... }, { ... } ] or { "questions": [ ... ] }.' };
  if (!list.length) return { error: 'The list is empty: there are no questions to import.' };
  return { list };
}

/** Pulls the JSON array out of a model reply that may be wrapped in prose or code fences. */
export function extractJsonArray(text) {
  const t = String(text || '');
  const start = t.indexOf('[');
  const end = t.lastIndexOf(']');
  if (start === -1 || end <= start) return null;
  try {
    const v = JSON.parse(t.slice(start, end + 1));
    return Array.isArray(v) ? v : null;
  } catch {
    return null;
  }
}
