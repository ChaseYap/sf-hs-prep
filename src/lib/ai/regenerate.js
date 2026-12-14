// "Regenerate with AI": 3 fresh Gemini questions per section for both tracks, strictly validated.
import { buildAIBatchPrompt } from './batch.js';
import { parseAiQuestions } from './parse.js';
import { EXAMS } from '../../config/exams.js';

const sectionIds = (exam) => EXAMS[exam].sections.map((s) => s.id);

/**
 * `run(prompt, opts)` calls Gemini with the saved key/model and resolves to { text, modelUsed }.
 * One track failing does not throw away the other's questions.
 */
export async function generateAiBatch(run, examplePool, existingKeys) {
  const exams = ['HSPT', 'STAR'];
  const results = await Promise.allSettled(
    exams.map((exam) =>
      run(buildAIBatchPrompt(exam, sectionIds(exam), 3, examplePool.filter((q) => q.exam === exam)), {
        maxOutputTokens: 6000,
        timeoutMs: 40000,
      }),
    ),
  );

  const out = { items: [], received: 0, discarded: 0, duplicates: 0, modelUsed: '', errors: [] };
  results.forEach((r, i) => {
    if (r.status === 'rejected') {
      out.errors.push(r.reason?.message || 'Request failed');
      return;
    }
    try {
      const parsed = parseAiQuestions(r.value.text, { exam: exams[i], sections: sectionIds(exams[i]), existingKeys });
      out.items.push(...parsed.items);
      out.received += parsed.received;
      out.discarded += parsed.discarded;
      out.duplicates += parsed.duplicates;
      out.modelUsed ||= r.value.modelUsed;
    } catch (err) {
      out.errors.push(err.message);
    }
  });
  if (!out.items.length && out.errors.length) throw new Error(out.errors[0]);
  return out;
}
