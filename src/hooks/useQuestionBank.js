import { useMemo, useState } from 'react';
import { PRACTICE_RAW } from '../data/practiceItems.js';
import { buildPracticeBank, composeBank } from '../data/bank.js';
import { contentKey, validateList } from '../lib/items.js';
import { KEYS, readJson, writeJson } from '../lib/storage.js';

// Imported sets are saved in this browser (localStorage) in the import format and re-validated
// on every load, so a damaged entry is dropped instead of breaking the app.
const toRaw = (q) => ({
  section: q.section,
  difficulty: q.difficulty,
  passage: q.passage,
  prompt: q.prompt,
  options: q.options,
  correctIndex: q.correctIndex,
  explanation: q.explanation,
  ...(q.sourceNote ? { source: q.sourceNote } : {}),
  ...(q.keepOrder ? { keepOrder: true } : {}),
});

function loadBatches() {
  const data = readJson(KEYS.imported);
  const list = Array.isArray(data?.batches) ? data.batches : [];
  return list
    .map((b) => {
      const id = String(b?.id || '').slice(0, 24) || Math.random().toString(36).slice(2, 10);
      const { items } = validateList(Array.isArray(b?.items) ? b.items : [], { origin: 'imported', idFor: (i) => `imp-${id}-${i}` });
      return { id, name: String(b?.name || 'Imported set').slice(0, 80), importedAt: Number(b?.importedAt) || 0, items };
    })
    .filter((b) => b.items.length);
}

const saveBatches = (batches) =>
  writeJson(KEYS.imported, {
    version: 1,
    batches: batches.map((b) => ({ id: b.id, name: b.name, importedAt: b.importedAt, items: b.items.map(toRaw) })),
  });

/** Every question source in one place: built-in practice, imported sets, AI-generated (this visit only). */
export function useQuestionBank() {
  const [practice, setPractice] = useState(() => buildPracticeBank(PRACTICE_RAW));
  const [batches, setBatches] = useState(loadBatches);
  const [aiItems, setAiItems] = useState([]);

  const imported = useMemo(() => batches.flatMap((b) => b.items), [batches]);
  const bank = useMemo(() => composeBank(practice, imported, aiItems), [practice, imported, aiItems]);
  const contentKeys = () => new Set([...practice, ...imported, ...aiItems].map(contentKey));

  return {
    bank,
    batches,
    contentKeys,

    /** Saves already-validated items as a new imported set. Returns { ok, error }. */
    addBatch(name, items) {
      const id = Date.now().toString(36);
      const batch = {
        id,
        name: name.trim().slice(0, 80) || 'Imported set',
        importedAt: Date.now(),
        items: items.map((q, i) => ({ ...q, id: `imp-${id}-${i}`, origin: 'imported' })),
      };
      const next = [...batches, batch];
      if (!saveBatches(next)) {
        return { ok: false, error: "This browser's storage is full, so the questions could not be saved. Remove an older imported set and try again." };
      }
      setBatches(next);
      return { ok: true };
    },

    removeBatch(id) {
      const next = batches.filter((b) => b.id !== id);
      saveBatches(next);
      setBatches(next);
    },

    /** Adds AI questions that aren't already in the bank; returns the ones added. */
    addAiItems(items) {
      const keys = contentKeys();
      const fresh = items.filter((q) => {
        const k = contentKey(q);
        if (keys.has(k)) return false;
        keys.add(k);
        return true;
      });
      if (fresh.length) setAiItems((prev) => [...prev, ...fresh]);
      return fresh;
    },

    /** New random numbers for the generated math questions (built-in written items stay). */
    refreshPractice() {
      setPractice(buildPracticeBank(PRACTICE_RAW));
    },

    /** Practice + imported questions of one track: format examples for AI prompts. */
    examplePool: (exam) => [...practice, ...imported].filter((q) => q.exam === exam),
  };
}
