import { useLayoutEffect, useMemo, useState } from 'react';
import { Ban, ListChecks, PenLine, Save, TriangleAlert } from 'lucide-react';
import { EXAMS, SIM_LANGUAGE_MINUTES_DEFAULT, SIM_LANGUAGE_MINUTES_RANGE, SIM_LOW_TIME } from '../config/exams.js';
import { useUi } from '../hooks/useSettings.js';
import { buildReport } from '../lib/report.js';
import { formatMinutes, formatSeconds } from '../lib/format.js';
import { optionFromKey, shouldYieldToFocused, useModeInput } from '../lib/input.js';
import { KEYS, readString, writeString } from '../lib/storage.js';
import { planSimulation, simCoverage } from '../lib/simulation.js';
import { analyzeFullTestPrompt } from '../lib/ai/prompts.js';
import { QuestionView } from '../components/QuestionView.jsx';
import { PrevNext, QuestionNavigator, TestColumn, TestTopBar } from '../components/TestChrome.jsx';
import { ResultsReport } from '../components/ResultsReport.jsx';
import { TestResultsJar } from '../components/MarbleJar.jsx';
import { idleAi } from '../components/AiText.jsx';
import { Button, FieldLabel, Notice, SectionTag, inputBase } from '../components/ui.jsx';

const SECTIONS = EXAMS.HSPT.sections;

function readLanguageMinutes() {
  const n = Number(readString(KEYS.simLanguageMinutes));
  const [lo, hi] = SIM_LANGUAGE_MINUTES_RANGE;
  return Number.isInteger(n) && n >= lo && n <= hi ? n : SIM_LANGUAGE_MINUTES_DEFAULT;
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** A new stage of the test starts at the top of the page (the set-up page's Start button sits low). */
export function useStartAtTop(key) {
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);
}
const listWords = (xs) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** The full HSPT practice test: set-up, one section at a time, breaks, then the results. */
export function FullTest({ sim, bank, gemini, requireKey, progress, onImport }) {
  const { status, sIdx } = sim.state;
  useStartAtTop(`${status}-${sIdx}`);
  if (status === 'RUNNING') return <SectionRunning sim={sim} />;
  if (status === 'BREAK') return <SectionBreak sim={sim} />;
  if (status === 'FINISHED') return <FullTestResults sim={sim} gemini={gemini} requireKey={requireKey} progress={progress} />;
  return <FullTestSetup pool={bank.HSPT} onStart={sim.start} onImport={onImport} />;
}

function FullTestSetup({ pool, onStart, onImport }) {
  const [languageMinutes, setLanguageMinutes] = useState(readLanguageMinutes);
  const [draft, setDraft] = useState(String(languageMinutes));
  const [choice, setChoice] = useState('ALL');
  const coverage = useMemo(() => simCoverage(pool, languageMinutes), [pool, languageMinutes]);
  const chosen = choice === 'ALL' ? coverage : coverage.filter((c) => c.id === choice);
  const short = coverage.filter((c) => c.short);
  const totalSeconds = chosen.reduce((t, c) => t + c.seconds, 0);
  const fullSeconds = coverage.reduce((t, c) => t + c.fullSeconds, 0);
  const canStart = chosen.some((c) => c.have > 0);
  const [lo, hi] = SIM_LANGUAGE_MINUTES_RANGE;

  const commitMinutes = (raw) => {
    const n = Math.round(Number(raw));
    const v = Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : languageMinutes;
    setLanguageMinutes(v);
    setDraft(String(v));
    writeString(KEYS.simLanguageMinutes, v === SIM_LANGUAGE_MINUTES_DEFAULT ? null : String(v));
  };

  const start = () => {
    const ids = choice === 'ALL' ? SECTIONS.map((s) => s.id) : [choice];
    const plan = planSimulation(pool, { sectionIds: ids, languageMinutes });
    if (plan.questions.length) onStart(plan);
  };

  const facts = [
    [ListChecks, `All five sections in test order, each with its own clock: about ${formatMinutes(fullSeconds)} of questions when every section is full. You can rest between sections.`],
    [PenLine, 'No penalty for wrong answers. Never leave a question blank: when time runs low, guess on every blank.'],
    [Ban, 'No calculator, as on the HSPT. Answers stay hidden until the end.'],
    [Save, "Your place is saved in this browser. The clock pauses if you leave this screen; on test day it won't."],
  ];

  return (
    <div className="mx-auto max-w-[46rem] rounded-soft border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
      <h1 className="t-title">Full HSPT practice test</h1>
      <ul className="mt-6 space-y-4">
        {facts.map(([Icon, text]) => (
          <li key={text} className="flex items-start gap-3">
            <Icon aria-hidden="true" size={22} strokeWidth={2} className="mt-0.5 shrink-0 text-ink-muted" />
            <span className="max-w-[60ch]">{text}</span>
          </li>
        ))}
      </ul>

      <table className="mt-8 w-full t-small">
        <caption className="mb-2 text-left t-heading">Sections</caption>
        <thead>
          <tr className="border-b border-line text-left text-ink-muted">
            <th scope="col" className="py-2 font-semibold">Section</th>
            <th scope="col" className="py-2 font-semibold">Questions</th>
            <th scope="col" className="py-2 text-right font-semibold">Time</th>
          </tr>
        </thead>
        <tbody>
          {coverage.map((c) => (
            <tr key={c.id} className="border-b border-line last:border-0">
              <th scope="row" className="py-2.5 text-left font-normal">
                <SectionTag section={c.id} />
              </th>
              <td className="py-2.5 tnum">
                {c.short ? (
                  <span className="inline-flex items-center gap-1.5 font-semibold">
                    <TriangleAlert aria-hidden="true" size={16} strokeWidth={2.25} className="text-warning" />
                    {c.have} of {c.want}, short
                  </span>
                ) : (
                  c.want
                )}
              </td>
              <td className="py-2.5 text-right tnum">
                {c.short && c.have ? (
                  <>
                    {formatMinutes(c.seconds)} <span className="text-ink-muted">of {formatMinutes(c.fullSeconds)}</span>
                  </>
                ) : c.have ? (
                  formatMinutes(c.seconds)
                ) : (
                  <span className="text-ink-muted">No questions yet</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {short.length > 0 && (
        <div className="mt-4">
          <Notice tone="warning">
            <p>
              {listWords(short.map((c) => c.id))} {short.length === 1 ? "doesn't" : "don't"} have enough questions for a full section yet, so{' '}
              {short.length === 1 ? 'it runs' : 'they run'} short, with the time cut to keep the real pace. The bank needs{' '}
              {listWords(short.map((c) => `${c.want - c.have} more ${c.id}`))} questions.
            </p>
            <Button variant="quiet" onClick={onImport} className="mt-1">
              Add questions on the Import screen
            </Button>
          </Notice>
        </div>
      )}

      <div className="mt-8 grid gap-6 sm:grid-cols-2">
        <div>
          <FieldLabel htmlFor="sim-sections">Take</FieldLabel>
          <select id="sim-sections" className={`${inputBase} w-full py-2 text-base`} value={choice} onChange={(e) => setChoice(e.target.value)}>
            <option value="ALL">The whole test ({formatMinutes(coverage.reduce((t, c) => t + c.seconds, 0))})</option>
            {coverage.map((c) => (
              <option key={c.id} value={c.id} disabled={!c.have}>
                {c.id} only ({plural(c.have, 'question')}, {formatMinutes(c.seconds)})
              </option>
            ))}
          </select>
        </div>
        <div>
          <FieldLabel htmlFor="sim-language-min">Language time limit, in minutes</FieldLabel>
          <input
            id="sim-language-min"
            type="number"
            inputMode="numeric"
            min={lo}
            max={hi}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={(e) => commitMinutes(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && commitMinutes(e.currentTarget.value)}
            aria-describedby="sim-language-hint"
            className={`${inputBase} w-28 py-2 text-base tnum`}
          />
          <p id="sim-language-hint" className="mt-1.5 t-small text-ink-muted">
            The HSPT's Language time limit isn't confirmed. {SIM_LANGUAGE_MINUTES_DEFAULT} minutes makes the whole test about 2.5 hours, as published. Check your HSPT guide.
          </p>
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-center gap-x-5 gap-y-3">
        <Button variant="primary" size="lg" onClick={start} disabled={!canStart}>
          {choice === 'ALL' ? 'Start the full test' : `Start ${choice}`}
        </Button>
        {canStart && <span className="t-small text-ink-muted tnum">{formatMinutes(totalSeconds)} on the clock in all</span>}
      </div>
    </div>
  );
}

/** Index of the first unanswered question in the running section, or -1. */
function firstBlank(state, sec) {
  for (let i = sec.start; i < sec.end; i++) if (state.answers[i] === undefined) return i;
  return -1;
}

function SectionRunning({ sim }) {
  const { state } = sim;
  const sec = state.sections[state.sIdx];
  const count = sec.end - sec.start;
  const local = state.idx - sec.start;
  const q = state.questions[state.idx];
  const [confirming, setConfirming] = useState(false);
  let answered = 0;
  for (let i = sec.start; i < sec.end; i++) if (state.answers[i] !== undefined) answered++;
  const blanks = count - answered;
  const blank = firstBlank(state, sec);
  const go = (i) => sim.goto(sec.start + i);
  const finish = () => {
    if (blanks > 0 && !confirming) setConfirming(true);
    else sim.finishSection();
  };
  const toBlank = () => blank >= 0 && sim.goto(blank);
  const lowTime = state.secondsLeft <= SIM_LOW_TIME && blanks > 0;

  useModeInput({
    onKey: (e) => {
      if (shouldYieldToFocused(e)) return;
      const opt = optionFromKey(e);
      if (opt !== null) {
        e.preventDefault();
        sim.select(opt);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go(local + 1);
      }
    },
    onSwipeLeft: () => go(local + 1),
    onSwipeRight: () => go(local - 1),
  });

  return (
    <TestColumn
      q={q}
      calm
      footer={<PrevNext idx={local} total={count} onGo={go} onFinish={finish} finishLabel="Finish section" />}
      top={
        <>
          <h1 className="sr-only">Full test in progress, {sec.id}</h1>
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 t-small text-ink-muted">
            <span className="font-semibold tnum">
              Section {state.sIdx + 1} of {state.sections.length}
            </span>
            <SectionTag section={sec.id} />
          </p>
          <TestTopBar
            label={`Question ${local + 1} of ${count}`}
            answered={answered}
            total={count}
            qSeconds={state.timeSpent[state.idx] || 0}
            timed
            secondsLeft={state.secondsLeft}
            totalSeconds={sec.seconds}
            lowTimeAt={SIM_LOW_TIME}
            onSubmit={finish}
            submitLabel="Finish section"
          />
          {confirming && blanks > 0 ? (
            <Notice tone="warning">
              <p>
                {plural(blanks, 'question is', 'questions are')} still blank. Wrong answers cost nothing, so guess on {blanks === 1 ? 'it' : 'them'} before you finish.
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                <Button onClick={() => { toBlank(); setConfirming(false); }}>Go to the first blank</Button>
                <Button variant="quiet" onClick={sim.finishSection}>
                  Finish anyway
                </Button>
              </div>
            </Notice>
          ) : (
            lowTime && (
              <Notice tone="warning">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span>Under a minute left and {plural(blanks, 'blank')}. Wrong answers cost nothing: guess on every blank.</span>
                  <Button variant="quiet" onClick={toBlank}>
                    Go to the first blank
                  </Button>
                </p>
              </Notice>
            )
          )}
          <QuestionNavigator questions={state.questions.slice(sec.start, sec.end)} offset={sec.start} idx={state.idx} answers={state.answers} onGo={sim.goto} />
        </>
      }
    >
      <QuestionView q={q} selected={state.answers[state.idx]} onSelect={(i) => sim.select(i)} showSource={false} />
    </TestColumn>
  );
}

function SectionBreak({ sim }) {
  const { state } = sim;
  const done = state.sections[state.sIdx - 1];
  const next = state.sections[state.sIdx];
  const doneCount = done.end - done.start;
  let answered = 0;
  for (let i = done.start; i < done.end; i++) if (state.answers[i] !== undefined) answered++;
  const used = state.used[state.sIdx - 1] || 0;
  const ranOut = used >= done.seconds;

  return (
    <div className="mx-auto max-w-[46rem] rounded-soft border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
      <p className="t-small font-semibold text-ink-muted tnum">
        Section {state.sIdx} of {state.sections.length} done
      </p>
      <h1 className="mt-1 t-title">{done.id} done</h1>
      <p className="mt-2 max-w-[60ch]">
        You answered {answered} of {doneCount}
        {ranOut ? ' before time ran out' : `, with ${formatSeconds(done.seconds - used)} left`}. Scores come at the end.
      </p>

      <div className="mt-8 border-t border-line pt-6">
        <h2 className="t-heading">
          Next: section {state.sIdx + 1}, {next.id}
        </h2>
        <p className="mt-1 max-w-[60ch] text-ink-muted">
          {plural(next.end - next.start, 'question')}, {formatMinutes(next.seconds)}. Take a short break if you like: the clock starts when you press Start.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Button variant="primary" size="lg" onClick={sim.startSection}>
            Start {next.id}
          </Button>
          <Button onClick={sim.endEarly}>End the test here</Button>
        </div>
        <p className="mt-3 t-small text-ink-muted">Ending here grades the sections you've taken.</p>
      </div>
    </div>
  );
}

function FullTestResults({ sim, gemini, requireKey, progress }) {
  const { isTablet } = useUi();
  const { state } = sim;
  const report = useMemo(
    () => buildReport({ questions: state.questions, answers: state.answers, timeSpent: state.timeSpent, timed: false }),
    [state.questions, state.answers, state.timeSpent],
  );
  const times = useMemo(
    () =>
      state.sections.map((s, i) => {
        let answered = 0;
        for (let k = s.start; k < s.end; k++) if (state.answers[k] !== undefined) answered++;
        return { id: s.id, used: state.used[i] || 0, limit: s.seconds, answered, total: s.end - s.start, short: s.end - s.start < s.want };
      }),
    [state.sections, state.used, state.answers],
  );
  const usedAll = times.reduce((t, s) => t + s.used, 0);
  const limitAll = times.reduce((t, s) => t + s.limit, 0);
  const whole = state.sections.length === SECTIONS.length;
  const [ai, setAi] = useState({ ...idleAi, at: 0 });
  const aiState = ai.at === state.startedAt ? ai : null;

  const analyze = async () => {
    if (!requireKey()) return;
    const at = state.startedAt;
    setAi({ loading: true, text: '', error: '', at });
    try {
      const { text } = await gemini.run(analyzeFullTestPrompt(report, times), { maxOutputTokens: 2400 });
      setAi({ loading: false, text, error: '', at });
    } catch (err) {
      setAi({ loading: false, text: '', error: err.message || 'Could not analyze the test.', at });
    }
  };

  const timeTable = (
    <section aria-labelledby="sim-time-title" className="mt-8 border-t border-line pt-6">
      <h2 id="sim-time-title" className="t-heading">
        Time by section
      </h2>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full t-small">
          <thead>
            <tr className="border-b border-line text-left text-ink-muted">
              <th scope="col" className="py-2 font-semibold">Section</th>
              <th scope="col" className="py-2 font-semibold">Answered</th>
              <th scope="col" className="py-2 text-right font-semibold">Time used</th>
            </tr>
          </thead>
          <tbody>
            {times.map((s) => (
              <tr key={s.id} className="border-b border-line last:border-0">
                <th scope="row" className={`text-left font-normal ${isTablet ? 'py-3' : 'py-2.5'}`}>
                  <SectionTag section={s.id} />
                  {s.short && <span className="ml-2 text-ink-muted">(short section)</span>}
                </th>
                <td className="tnum">
                  {s.answered} of {s.total}
                  {s.answered < s.total && <span className="text-ink-muted">, {s.total - s.answered} blank</span>}
                </td>
                <td className="text-right tnum">
                  {formatSeconds(s.used)} <span className="text-ink-muted">of {formatSeconds(s.limit)}</span>
                  {s.used >= s.limit && <span className="ml-1 font-semibold">(time ran out)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );

  return (
    <ResultsReport
      key={state.startedAt}
      runKey={`full-${state.startedAt}`}
      title={whole ? 'Full HSPT results' : state.sections.length === 1 ? `${state.sections[0].id} results` : 'HSPT practice test results'}
      details={`${plural(state.sections.length, 'section')}, ${plural(report.total, 'question')}, ${formatMinutes(usedAll)} of the ${formatMinutes(limitAll)} allowed. These are raw scores: the HSPT turns them into scaled scores and percentiles, which this app can't work out.`}
      report={report}
      simulated={state.meta.simulated}
      extra={timeTable}
      reviewDefault={report.total > 60 ? 'WRONG' : 'ALL'}
      jar={<TestResultsJar kind="full" state={state} progress={progress} />}
      primaryAction={<Button variant="primary" onClick={sim.reset}>Set up another test</Button>}
      ai={{
        onAnalyze: analyze,
        state: aiState,
        hasKey: gemini.hasKey,
        model: gemini.model,
        loadingText: 'Reviewing every section, your pacing and the questions you missed...',
      }}
    />
  );
}
