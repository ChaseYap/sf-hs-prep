// Strict parsing of Gemini's question lists (brief 12.5): every item goes through the same
// validator as the import screen. Malformed items are dropped and counted, never patched
// with placeholders or a guessed correctIndex.
import { extractJsonArray, validateList, withShuffledOptions } from '../items.js';

/**
 * @returns {{ items: object[], received: number, discarded: number, duplicates: number }}
 * Throws when the reply contains no JSON array at all.
 */
export function parseAiQuestions(text, { exam, sections, existingKeys = new Set() }) {
  const list = extractJsonArray(text);
  if (!list) throw new Error("Gemini's reply wasn't a valid question list. Please try again.");
  const stamp = Date.now().toString(36);
  const { items, problems, duplicates } = validateList(list, {
    origin: 'ai',
    exam,
    allowedSections: sections,
    requireExplanation: true,
    existingKeys,
    idFor: (i) => `ai-${exam}-${stamp}-${i}`,
  });
  if (problems.length && import.meta.env?.DEV) {
    console.info('Dropped AI questions:', problems.map((p) => `${p.label}: ${p.errors.join('; ')}`));
  }
  // Models tend to put the answer in the same position; shuffle unless the order matters.
  return { items: items.map(withShuffledOptions), received: list.length, discarded: problems.length, duplicates: duplicates.length };
}

/** "Gemini sent 15 questions; 2 failed the checks, so those were left out." or ''. */
export function droppedNote({ received, discarded, duplicates }) {
  const dropped = discarded + duplicates;
  if (!dropped) return '';
  const why = [discarded && `${discarded} failed the checks`, duplicates && `${duplicates} were already in the bank`].filter(Boolean).join(' and ');
  return `Gemini sent ${received} questions; ${why}, so ${dropped === 1 ? 'that one was' : 'those were'} left out.`;
}
