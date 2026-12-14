import { useState } from 'react';
import { EXAMS } from '../config/exams.js';
import { ORIGINS, parseQuestionsJson, validateList } from '../lib/items.js';
import { CircleAlert } from 'lucide-react';
import { Button, Card, FieldLabel, Notice, inputClass } from '../components/ui.jsx';
import { useUi } from '../hooks/useSettings.js';

const MAX_BYTES = 2 * 1024 * 1024;
const MAX_QUESTIONS = 2000;
const MAX_LISTED = 50;

const EXAMPLE = [
  {
    section: 'Mathematics',
    difficulty: 'Standard',
    passage: null,
    prompt: 'What is 15% of 60?',
    options: ['9', '6', '15', '12'],
    correctIndex: 0,
    explanation: '15% of 60 = 0.15 × 60 = 9.',
    source: 'My worksheet',
  },
  {
    section: 'Star Reading: Vocab in Context',
    difficulty: 'Challenge',
    passage: 'The hikers were **famished** after six hours on the trail, so they ate every last sandwich.',
    prompt: 'What does the bolded word most likely mean?',
    options: ['Very tired', 'Very hungry', 'Lost', 'Cheerful'],
    correctIndex: 1,
    explanation: 'Eating every last sandwich after a long hike shows they were very hungry.',
    source: 'My worksheet',
  },
];
const EXAMPLE_TEXT = JSON.stringify(EXAMPLE, null, 2);

const FIELDS = [
  ['section', 'Required. One of the section names below; it also decides HSPT or Lowell Star.'],
  ['difficulty', 'Required. "Standard", "Challenge" or "Advanced".'],
  ['passage', 'The reading passage, or null. Required for Reading and Star Reading questions. In Vocab in Context, wrap the word in **double asterisks**.'],
  ['prompt', 'Required. The question.'],
  ['options', 'Required. Exactly 4 different answers. They stay in the order you give.'],
  ['correctIndex', 'Required. Where the right answer is: 0 = first, 1 = second, 2 = third, 3 = fourth.'],
  ['explanation', 'Optional, but it is what you read after answering.'],
  ['source', 'Optional note, such as where the questions came from.'],
];

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const formatDate = (ms) => (ms ? new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }) : 'earlier');
function sectionSummary(items) {
  const counts = {};
  for (const q of items) counts[q.section] = (counts[q.section] || 0) + 1;
  return Object.entries(counts)
    .map(([s, n]) => `${s} ${n}`)
    .join(', ');
}

export function ImportQuestions({ store, onChanged, regen, onRegenerate, onDismissRegen }) {
  const { isTablet } = useUi();
  const [text, setText] = useState('');
  const [name, setName] = useState('');
  const [check, setCheck] = useState(null); // { error } | { items, problems, duplicates, total }
  const [done, setDone] = useState(null); // { tone, text }
  const [confirmId, setConfirmId] = useState(null);

  const edit = (t) => {
    setText(t);
    setCheck(null);
    setDone(null);
  };

  const onFile = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // choosing the same file again still fires change
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setCheck({ error: `That file is ${(file.size / 1048576).toFixed(1)} MB. The limit is 2 MB.` });
      return;
    }
    edit(await file.text());
    setName(file.name.replace(/\.json$/i, ''));
  };

  const runCheck = () => {
    setDone(null);
    const parsed = parseQuestionsJson(text);
    if (parsed.error) {
      setCheck({ error: parsed.error });
      return;
    }
    if (parsed.list.length > MAX_QUESTIONS) {
      setCheck({ error: `That is ${parsed.list.length} questions. Import at most ${MAX_QUESTIONS} at a time.` });
      return;
    }
    const res = validateList(parsed.list, { origin: 'imported', existingKeys: store.contentKeys(), idFor: (i) => `check-${i}` });
    setCheck({ ...res, total: parsed.list.length });
  };

  const doImport = () => {
    const label = name.trim() || `Pasted ${formatDate(Date.now())}`;
    const count = check.items.length;
    const r = store.addBatch(label, check.items);
    if (!r.ok) {
      setDone({ tone: 'error', text: r.error });
      return;
    }
    setDone({
      tone: 'success',
      text: `Imported ${plural(count, 'question')} as "${label}". They are tagged "${ORIGINS.imported}" and now appear in practice, sprints and custom tests.`,
    });
    setText('');
    setName('');
    setCheck(null);
    onChanged?.();
  };

  const remove = (id) => {
    store.removeBatch(id);
    setConfirmId(null);
    onChanged?.();
  };

  const ready = check?.items?.length || 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Card>
        <div className="border-b border-line pb-5">
          <h1 className="t-title">Import questions</h1>
          <p className="mt-1 max-w-[65ch] text-ink-muted">
            Add your own questions as JSON, for HSPT or Lowell Star. Every question is checked first, and nothing is saved until you
            press Import. Imported questions are tagged "{ORIGINS.imported}" and saved in this browser only.
          </p>
        </div>

        <div className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <label className="min-w-0 max-w-full t-small">
              <span className="sr-only">Choose a JSON file</span>
              <input
                type="file"
                accept=".json,application/json"
                onChange={onFile}
                className={`max-w-full t-small text-ink-muted file:mr-3 ${isTablet ? 'file:min-h-11' : 'file:min-h-10'} file:cursor-pointer file:rounded-full file:border file:border-line file:bg-surface file:px-5 file:text-base file:font-semibold file:text-ink hover:file:border-field`}
              />
            </label>
            <Button variant="quiet" onClick={() => edit(EXAMPLE_TEXT)}>
              Put the example in the box
            </Button>
          </div>

          <div>
            <FieldLabel htmlFor="import-json">Questions (JSON)</FieldLabel>
            <textarea
              id="import-json"
              rows={10}
              spellCheck={false}
              value={text}
              onChange={(e) => edit(e.target.value)}
              placeholder='[ { "section": "Mathematics", "difficulty": "Standard", "passage": null, "prompt": "...", "options": ["...", "...", "...", "..."], "correctIndex": 0, "explanation": "..." } ]'
              className={`${inputClass} font-mono t-small leading-relaxed`}
            />
          </div>

          <div className="flex justify-end">
            <Button variant="primary" onClick={runCheck} disabled={!text.trim()}>
              Check questions
            </Button>
          </div>

          {done && <Notice tone={done.tone}>{done.text}</Notice>}
          {check?.error && <Notice tone="error">{check.error}</Notice>}

          {check && !check.error && (
            <section aria-live="polite" aria-label="Check results" className="space-y-4 border-t border-line pt-4">
              <p className="font-semibold">
                {ready} ready to import, {plural(check.problems.length, 'question')} with problems,{' '}
                {check.duplicates.length} already in the bank
              </p>
              {ready > 0 && <p className="t-small text-ink-muted">{sectionSummary(check.items)}</p>}

              {check.problems.length > 0 && (
                <div>
                  <h3 className="font-semibold">
                    {ready > 0 ? 'These will be skipped. Fix them and check again, or import the rest:' : 'Fix these and check again:'}
                  </h3>
                  <ul className="mt-2 max-h-80 space-y-2 overflow-y-auto pr-1 t-small">
                    {check.problems.slice(0, MAX_LISTED).map((p) => (
                      <li key={p.label} className="flex items-start gap-3 rounded-soft bg-surface-2 px-4 py-3">
                        <CircleAlert aria-hidden="true" size={18} strokeWidth={2.25} className="mt-px shrink-0 text-error" />
                        <div>
                          <strong>{p.label}</strong>
                          <ul className="mt-1 list-disc pl-5">
                            {p.errors.map((e) => (
                              <li key={e}>{e}</li>
                            ))}
                          </ul>
                        </div>
                      </li>
                    ))}
                  </ul>
                  {check.problems.length > MAX_LISTED && (
                    <p className="mt-2 t-small text-ink-muted">And {check.problems.length - MAX_LISTED} more.</p>
                  )}
                </div>
              )}

              {check.duplicates.length > 0 && (
                <details className="t-small">
                  <summary className="cursor-pointer py-3 font-semibold">{plural(check.duplicates.length, 'question')} skipped as already in the bank</summary>
                  <ul className="mt-2 list-disc pl-5 text-ink-muted">
                    {check.duplicates.slice(0, MAX_LISTED).map((d) => (
                      <li key={d}>{d}</li>
                    ))}
                  </ul>
                </details>
              )}

              {ready > 0 && (
                <div className="flex flex-col gap-3 rounded-soft bg-surface-2 p-4 sm:flex-row sm:items-end">
                  <div className="flex-1">
                    <FieldLabel htmlFor="import-name">Name this set</FieldLabel>
                    <input
                      id="import-name"
                      type="text"
                      maxLength={80}
                      className={inputClass}
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder={`Pasted ${formatDate(Date.now())}`}
                    />
                  </div>
                  <Button variant="primary" onClick={doImport}>
                    Import {plural(ready, 'question')}
                  </Button>
                </div>
              )}
            </section>
          )}
        </div>
      </Card>

      {onRegenerate && (
        <Card aria-labelledby="ask-gemini-title">
          <h2 id="ask-gemini-title" className="t-heading">
            Ask Gemini for new questions
          </h2>
          <p className="mt-1 max-w-[65ch] t-small text-ink-muted">
            Gemini writes 3 new questions for every HSPT and Lowell Star section, and the math drills get new numbers. Questions that fail
            the checks are left out. AI questions are tagged "{ORIGINS.ai}" and last until this page is closed or reloaded.
          </p>
          <div className="mt-4">
            <Button onClick={onRegenerate} disabled={regen.loading}>
              {regen.loading ? 'Gemini is writing...' : 'Ask Gemini for new questions'}
            </Button>
          </div>
          {(regen.loading || regen.status || regen.error) && (
            <div className="mt-4">
              <Notice tone={regen.error ? 'error' : regen.loading ? 'info' : 'success'} onDismiss={regen.loading ? undefined : onDismissRegen}>
                {regen.error || regen.status}
              </Notice>
            </div>
          )}
        </Card>
      )}

      <Card>
        <h2 className="t-heading">Your imported sets</h2>
        {store.batches.length === 0 ? (
          <p className="mt-2 text-ink-muted">None yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-line">
            {store.batches.map((b) => (
              <li key={b.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <p className="font-semibold">{b.name}</p>
                  <p className="t-small text-ink-muted">
                    {plural(b.items.length, 'question')}, imported {formatDate(b.importedAt)}. {sectionSummary(b.items)}
                  </p>
                </div>
                {confirmId === b.id ? (
                  <div className="flex items-center gap-2" role="group" aria-label={`Confirm removing ${b.name}`}>
                    <span className="t-small">Remove all {plural(b.items.length, 'question')}?</span>
                    <Button onClick={() => remove(b.id)}>Yes, remove</Button>
                    <Button variant="quiet" onClick={() => setConfirmId(null)}>
                      Cancel
                    </Button>
                  </div>
                ) : (
                  <Button onClick={() => setConfirmId(b.id)} aria-label={`Remove ${b.name}`}>
                    Remove
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card>
        <details>
          <summary className="-my-2.5 cursor-pointer py-2.5 t-heading">Format, section names and an example</summary>
          <dl className="mt-4 grid gap-x-4 gap-y-2 t-small sm:grid-cols-[9rem_1fr]">
            {FIELDS.map(([k, v]) => (
              <div key={k} className="contents">
                <dt>
                  <code className="rounded-tight bg-surface-2 px-1.5 py-0.5">{k}</code>
                </dt>
                <dd className="text-ink-muted">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid gap-4 t-small sm:grid-cols-2">
            {Object.values(EXAMS).map((e) => (
              <div key={e.id}>
                <h3 className="font-semibold">{e.label} sections</h3>
                <ul className="mt-1 list-disc pl-5">
                  {e.sections.map((s) => (
                    <li key={s.id}>{s.id}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="mt-4 t-small text-ink-muted">A file can be a list of questions, or <code>{'{ "questions": [ ... ] }'}</code>.</p>
          <pre className="mt-2 overflow-x-auto rounded-soft bg-surface-2 p-4 t-small leading-relaxed">{EXAMPLE_TEXT}</pre>
        </details>
      </Card>
    </div>
  );
}
