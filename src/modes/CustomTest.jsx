import { useMemo, useState } from 'react';
import { CUSTOM_COUNTS, CUSTOM_LOW_TIME, CUSTOM_PACES, EXAMS, sectionColor } from '../config/exams.js';
import { formatSeconds } from '../lib/format.js';
import { buildReport } from '../lib/report.js';
import { ORIGINS, ORIGIN_IDS, contentKey } from '../lib/items.js';
import { optionFromKey, shouldYieldToFocused, useModeInput } from '../lib/input.js';
import { analyzeCustomPrompt } from '../lib/ai/prompts.js';
import { Feedback, QuestionView } from '../components/QuestionView.jsx';
import { PrevNext, QuestionNavigator, TestColumn, TestTopBar } from '../components/TestChrome.jsx';
import { ResultsReport } from '../components/ResultsReport.jsx';
import { CornerJar, TestResultsJar } from '../components/MarbleJar.jsx';
import { Reveal } from '../components/anim.jsx';
import { addGroups, groupCountsFrom, groupTotal } from '../lib/jarGeometry.js';
import { testMarbles } from '../lib/progress.js';
import { idleAi } from '../components/AiText.jsx';
import { Button, FieldLabel, Notice, inputClass } from '../components/ui.jsx';

export function CustomTest(props) {
  const { session } = props;
  if (session.state.status === 'RUNNING') return <CustomRunning session={session} progress={props.progress} />;
  if (session.state.status === 'FINISHED') return <CustomResults {...props} />;
  return <CustomBuilder {...props} />;
}

// The two-way source choice gets tiles (soft corners: content she picks). Topics are plain
// checkbox rows, so five ticked topics don't turn into a wall of outlined boxes.
const tile = (on) =>
  `flex cursor-pointer items-start gap-3 rounded-soft border-2 px-4 py-3 ${on ? 'border-primary bg-tint-primary' : 'border-line bg-surface hover:border-field'}`;
const control = 'mt-1 h-4 w-4 shrink-0 accent-[var(--primary)]';
const topicRow = 'flex min-h-11 cursor-pointer items-center gap-3 rounded-tight px-2 hover:bg-surface-2';
const topicBox = 'h-4 w-4 shrink-0 accent-[var(--primary)]';

// ---------------------------------------------------------------------------
// 1. Builder
// ---------------------------------------------------------------------------
function CustomBuilder({ exam, examBank, config, updateConfig, gen, onStart, gemini }) {
  const topics = EXAMS[exam].sections.map((s) => s.id);
  const isAI = config.source === 'AI';

  // Unique bank questions that match the topic/difficulty choices, per source.
  const byOrigin = useMemo(() => {
    const keys = { ALL: new Set(), practice: new Set(), ai: new Set(), imported: new Set() };
    for (const q of examBank) {
      if (!config.topics.includes(q.section)) continue;
      if (config.difficulty !== 'Mixed' && q.difficulty !== config.difficulty) continue;
      const k = contentKey(q);
      keys.ALL.add(k);
      keys[q.origin]?.add(k);
    }
    return Object.fromEntries(Object.entries(keys).map(([o, s]) => [o, s.size]));
  }, [examBank, config.topics, config.difficulty]);
  const available = byOrigin[config.origin] ?? 0;

  const toggleTopic = (t) =>
    updateConfig({ topics: config.topics.includes(t) ? config.topics.filter((x) => x !== t) : [...config.topics, t] });

  let startLabel;
  if (gen.loading) startLabel = `Writing ${config.questionCount} questions...`;
  else if (!isAI) startLabel = `Start ${Math.min(config.questionCount, available)}-question test`;
  else startLabel = gemini.hasKey ? `Write a ${config.questionCount}-question test` : 'Add a Gemini key to write a test';

  return (
    <div className="mx-auto max-w-3xl rounded-soft border border-line bg-surface px-5 py-6 sm:px-8 sm:py-8">
      <h1 className="t-title">Build your own {EXAMS[exam].label} practice test</h1>
      <p className="mt-1 text-ink-muted">Pick the topics, length, difficulty and timer.</p>

      <div className="mt-8 space-y-8">
        <fieldset>
          <legend className="mb-3 font-semibold">Where the questions come from</legend>
          <div className="grid gap-3 sm:grid-cols-2">
            {[
              ['BANK', 'Question bank', 'Practice, imported and earlier AI questions. No key needed.'],
              ['AI', 'Gemini writes new ones', 'Needs your Gemini key.'],
            ].map(([id, label, hint]) => (
              <label key={id} className={tile(config.source === id)}>
                <input type="radio" name="custom-source" value={id} checked={config.source === id} onChange={() => updateConfig({ source: id })} className={control} />
                <span>
                  <span className="block font-semibold">{label}</span>
                  <span className="block t-small text-ink-muted">{hint}</span>
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <fieldset>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <legend className="font-semibold">Topics</legend>
            <div className="flex items-center gap-3 t-small">
              <Button variant="quiet" onClick={() => updateConfig({ topics: [...topics] })}>
                Select all
              </Button>
              <Button variant="quiet" onClick={() => updateConfig({ topics: [] })}>
                Clear
              </Button>
            </div>
          </div>
          <div className="-mx-2 grid gap-x-6 sm:grid-cols-2">
            {topics.map((t) => (
              <label key={t} className={topicRow}>
                <input type="checkbox" checked={config.topics.includes(t)} onChange={() => toggleTopic(t)} className={topicBox} />
                <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: sectionColor(t) }} />
                <span>{t}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="grid gap-5 sm:grid-cols-3">
          <div>
            <FieldLabel htmlFor="cfg-count">Number of questions</FieldLabel>
            <select id="cfg-count" className={inputClass} value={config.questionCount} onChange={(e) => updateConfig({ questionCount: Number(e.target.value) })}>
              {CUSTOM_COUNTS.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="cfg-diff">Difficulty</FieldLabel>
            <select id="cfg-diff" className={inputClass} value={config.difficulty} onChange={(e) => updateConfig({ difficulty: e.target.value })}>
              <option value="Mixed">Mixed (all levels)</option>
              <option value="Standard">Standard</option>
              <option value="Challenge">Challenge</option>
              <option value="Advanced">Advanced</option>
            </select>
          </div>
          <div>
            <FieldLabel htmlFor="cfg-feedback">When to show answers</FieldLabel>
            <select id="cfg-feedback" className={inputClass} value={config.feedbackMode} onChange={(e) => updateConfig({ feedbackMode: e.target.value })}>
              <option value="END">At the end, like a test</option>
              <option value="INSTANT">Right after each answer</option>
            </select>
          </div>
        </div>

        <div className="flex flex-col justify-between gap-4 rounded-soft bg-surface-2 px-4 py-4 sm:flex-row sm:items-center">
          <label className="flex cursor-pointer items-start gap-3">
            <input type="checkbox" checked={config.timed} onChange={(e) => updateConfig({ timed: e.target.checked })} className={control} />
            <span>
              <span className="block font-semibold">Countdown timer</span>
              <span className="block t-small text-ink-muted">
                {config.timed
                  ? `${formatSeconds(config.questionCount * config.secondsPerQuestion)} in total, ${config.secondsPerQuestion} seconds a question`
                  : 'Untimed: take as long as you need'}
              </span>
            </span>
          </label>
          {config.timed && (
            <div className="sm:w-56">
              <label className="sr-only" htmlFor="cfg-pace">
                Pace
              </label>
              <select id="cfg-pace" className={inputClass} value={config.secondsPerQuestion} onChange={(e) => updateConfig({ secondsPerQuestion: Number(e.target.value) })}>
                {CUSTOM_PACES.map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {isAI ? (
          <div>
            <FieldLabel htmlFor="cfg-focus">Focus notes (optional)</FieldLabel>
            <input
              id="cfg-focus"
              type="text"
              className={inputClass}
              value={config.focusNotes}
              onChange={(e) => updateConfig({ focusNotes: e.target.value })}
              placeholder='For example "fraction word problems, analogies, comma rules"'
            />
            <p className="mt-1.5 t-small text-ink-muted">
              Gemini's questions are checked before the test starts, and any with missing or repeated answers are left out. They are tagged "
              {ORIGINS.ai}".
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div className="sm:w-72">
              <FieldLabel htmlFor="cfg-origin">Question source</FieldLabel>
              <select id="cfg-origin" className={inputClass} value={config.origin} onChange={(e) => updateConfig({ origin: e.target.value })}>
                <option value="ALL">All sources ({byOrigin.ALL})</option>
                {ORIGIN_IDS.map((o) => (
                  <option key={o} value={o} disabled={!byOrigin[o] && config.origin !== o}>
                    {ORIGINS[o]} ({byOrigin[o]})
                  </option>
                ))}
              </select>
            </div>
            <p className="t-small text-ink-muted tnum" aria-live="polite">
              {available} matching question{available === 1 ? '' : 's'}
              {available < config.questionCount && available > 0 ? `, so this test will have ${available}` : ''}.
            </p>
          </div>
        )}

        {gen.error && <Notice tone="error">{gen.error}</Notice>}

        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-6">
          <span className="t-small text-ink-muted">{isAI ? (gemini.hasKey ? `Uses ${gemini.model}` : 'Needs your free Gemini key (Settings, or the key button at the top)') : ''}</span>
          <Button variant="primary" size="lg" onClick={onStart} disabled={gen.loading || (!isAI && available === 0)}>
            {startLabel}
          </Button>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Running
// ---------------------------------------------------------------------------
/** Untimed tests with answers shown right away drop marbles live, like practice. */
const dropsLive = (state) => state.meta.config.feedbackMode === 'INSTANT' && !state.timed && !state.meta.simulated;

function CustomRunning({ session, progress }) {
  const { state } = session;
  const cfg = state.meta.config;
  const instant = cfg.feedbackMode === 'INSTANT';
  const earned = groupCountsFrom(testMarbles(state.questions, state.answers));
  const rightSoFar = groupTotal(earned);
  const q = state.questions[state.idx];
  const picked = state.answers[state.idx];
  const answered = picked !== undefined;
  const go = (i) => session.goto(i);
  const select = (i) => session.select(i, { lock: instant });

  useModeInput({
    onKey: (e) => {
      if (shouldYieldToFocused(e)) return;
      const opt = optionFromKey(e);
      if (opt !== null) {
        e.preventDefault();
        select(opt);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go(state.idx + 1);
      }
    },
    onSwipeLeft: () => go(state.idx + 1),
    onSwipeRight: () => go(state.idx - 1),
  });

  const column = (
    <TestColumn
      q={q}
      calm={state.timed}
      dep={`${q.id}:${instant && answered}`}
      footer={<PrevNext idx={state.idx} total={state.questions.length} onGo={go} onFinish={session.finish} finishLabel="Finish and grade" />}
      top={
        <>
          <h1 className="sr-only">Custom test in progress</h1>
          {state.meta.note && <Notice tone="warning">{state.meta.note}</Notice>}
          <TestTopBar
            label={`Question ${state.idx + 1} of ${state.questions.length}`}
            answered={Object.keys(state.answers).length}
            total={state.questions.length}
            qSeconds={state.timeSpent[state.idx] || 0}
            timed={state.timed}
            secondsLeft={state.secondsLeft}
            totalSeconds={state.totalSeconds}
            lowTimeAt={CUSTOM_LOW_TIME}
            onSubmit={session.finish}
          />
          <QuestionNavigator questions={state.questions} idx={state.idx} answers={state.answers} onGo={go} correctness={instant} />
        </>
      }
    >
      <QuestionView q={q} selected={picked} reveal={instant && answered} locked={instant && answered} onSelect={select} />
      {instant && answered && (
        <Reveal delay={0.12} className="mt-6">
          <Feedback q={q} picked={picked} />
        </Reveal>
      )}
    </TestColumn>
  );
  if (!dropsLive(state)) return column;
  return (
    <>
      {column}
      <CornerJar counts={addGroups(groupCountsFrom(progress.marbles), earned)}>
        <p className="font-semibold tnum">{rightSoFar} right so far</p>
        <p className="text-ink-muted">Marbles are saved when you finish</p>
      </CornerJar>
    </>
  );
}

// ---------------------------------------------------------------------------
// 3. Results
// ---------------------------------------------------------------------------
function CustomResults({ session, exam, gemini, requireKey, progress }) {
  const { state } = session;
  const cfg = state.meta.config;
  const report = useMemo(() => buildReport(state), [state]);
  const [ai, setAi] = useState({ ...idleAi, at: 0 });
  const aiState = ai.at === state.startedAt ? ai : null;

  const analyze = async () => {
    if (!requireKey()) return;
    const at = state.startedAt;
    setAi({ loading: true, text: '', error: '', at });
    try {
      const { text } = await gemini.run(analyzeCustomPrompt(exam, cfg, report), { maxOutputTokens: 2200 });
      setAi({ loading: false, text, error: '', at });
    } catch (err) {
      setAi({ loading: false, text: '', error: err.message || 'Could not analyze custom test.', at });
    }
  };

  const source = cfg.source === 'AI' ? 'Questions written by Gemini' : cfg.origin === 'ALL' ? 'Questions from all sources' : `${ORIGINS[cfg.origin]} questions`;
  const level = cfg.difficulty === 'Mixed' ? 'mixed difficulty' : `${cfg.difficulty} difficulty`;
  const timing = state.timed ? `${formatSeconds(state.totalSeconds)} on the clock` : 'untimed';

  return (
    <ResultsReport
      key={state.startedAt}
      runKey={`custom-${state.startedAt}`}
      title={`Custom test results, ${EXAMS[exam].label}`}
      details={`${source}, ${level}, ${timing}.`}
      report={report}
      simulated={state.meta.simulated}
      jar={<TestResultsJar kind="custom" state={state} progress={progress} live={dropsLive(state)} />}
      primaryAction={
        <Button variant="primary" onClick={session.reset}>
          Build another test
        </Button>
      }
      ai={{
        onAnalyze: analyze,
        state: aiState,
        hasKey: gemini.hasKey,
        model: gemini.model,
        loadingText: 'Reviewing your answers and pacing...',
      }}
    />
  );
}
