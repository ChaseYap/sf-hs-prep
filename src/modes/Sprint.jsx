import { useMemo, useState } from 'react';
import { EyeOff, ListChecks, Timer } from 'lucide-react';
import { EXAMS, SPRINT_COUNT, SPRINT_LOW_TIME, SPRINT_TOTAL_SECONDS } from '../config/exams.js';
import { buildReport } from '../lib/report.js';
import { optionFromKey, shouldYieldToFocused, useModeInput } from '../lib/input.js';
import { analyzeSprintPrompt } from '../lib/ai/prompts.js';
import { QuestionView } from '../components/QuestionView.jsx';
import { PrevNext, QuestionNavigator, TestColumn, TestTopBar } from '../components/TestChrome.jsx';
import { ResultsReport } from '../components/ResultsReport.jsx';
import { TestResultsJar } from '../components/MarbleJar.jsx';
import { idleAi } from '../components/AiText.jsx';
import { Button } from '../components/ui.jsx';

export function Sprint({ session, exam, onStart, gemini, requireKey, progress }) {
  const { state } = session;

  if (state.status === 'RUNNING') return <SprintRunning session={session} />;
  if (state.status === 'FINISHED') {
    return <SprintResults session={session} exam={exam} onStart={onStart} gemini={gemini} requireKey={requireKey} progress={progress} />;
  }

  const minutes = Math.round(SPRINT_TOTAL_SECONDS / 60);
  const pace = Math.round(SPRINT_TOTAL_SECONDS / SPRINT_COUNT);
  const facts = [
    [ListChecks, `${SPRINT_COUNT} questions, spread across every ${EXAMS[exam].label} section.`],
    [Timer, `${minutes} minutes on the clock, about ${pace} seconds a question.`],
    [EyeOff, 'Answers stay hidden until you finish. Then you can review every miss and ask Gemini for coach notes.'],
  ];

  return (
    <div className="mx-auto max-w-[46rem] rounded-soft border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
      <h1 className="t-title">
        {SPRINT_COUNT}-question sprint, {EXAMS[exam].label}
      </h1>
      <ul className="mt-6 space-y-4">
        {facts.map(([Icon, text]) => (
          <li key={text} className="flex items-start gap-3">
            <Icon aria-hidden="true" size={22} strokeWidth={2} className="mt-0.5 shrink-0 text-ink-muted" />
            <span className="max-w-[60ch]">{text}</span>
          </li>
        ))}
      </ul>
      <div className="mt-8">
        <Button variant="primary" size="lg" onClick={onStart}>
          Start the sprint
        </Button>
      </div>
    </div>
  );
}

function SprintRunning({ session }) {
  const { state } = session;
  const q = state.questions[state.idx];
  const go = (i) => session.goto(i);

  useModeInput({
    onKey: (e) => {
      if (shouldYieldToFocused(e)) return;
      const opt = optionFromKey(e);
      if (opt !== null) {
        e.preventDefault();
        session.select(opt);
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go(state.idx + 1);
      }
    },
    onSwipeLeft: () => go(state.idx + 1),
    onSwipeRight: () => go(state.idx - 1),
  });

  return (
    <TestColumn
      q={q}
      calm
      footer={<PrevNext idx={state.idx} total={state.questions.length} onGo={go} onFinish={session.finish} finishLabel="Finish and grade" />}
      top={
        <>
          <h1 className="sr-only">Sprint in progress</h1>
          <TestTopBar
            label={`Question ${state.idx + 1} of ${state.questions.length}`}
            answered={Object.keys(state.answers).length}
            total={state.questions.length}
            qSeconds={state.timeSpent[state.idx] || 0}
            timed
            secondsLeft={state.secondsLeft}
            totalSeconds={state.totalSeconds}
            lowTimeAt={SPRINT_LOW_TIME}
            onSubmit={session.finish}
          />
          <QuestionNavigator questions={state.questions} idx={state.idx} answers={state.answers} onGo={go} />
        </>
      }
    >
      <QuestionView q={q} selected={state.answers[state.idx]} onSelect={(i) => session.select(i)} showSource={false} />
    </TestColumn>
  );
}

function SprintResults({ session, exam, onStart, gemini, requireKey, progress }) {
  const { state } = session;
  const report = useMemo(() => buildReport(state), [state]);
  const [ai, setAi] = useState({ ...idleAi, at: 0 });
  const aiState = ai.at === state.startedAt ? ai : null;

  const analyze = async () => {
    if (!requireKey()) return;
    const at = state.startedAt;
    setAi({ loading: true, text: '', error: '', at });
    try {
      const { text } = await gemini.run(analyzeSprintPrompt(exam, report), { maxOutputTokens: 2200 });
      setAi({ loading: false, text, error: '', at });
    } catch (err) {
      setAi({ loading: false, text: '', error: err.message || 'Could not analyze sprint performance.', at });
    }
  };

  return (
    <ResultsReport
      key={state.startedAt}
      runKey={`sprint-${state.startedAt}`}
      title={`Sprint results, ${EXAMS[exam].label}`}
      details={`${SPRINT_COUNT} questions from every section, ${Math.round(SPRINT_TOTAL_SECONDS / 60)} minutes on the clock.`}
      report={report}
      simulated={state.meta.simulated}
      jar={<TestResultsJar kind="sprint" state={state} progress={progress} />}
      primaryAction={
        <Button variant="primary" onClick={onStart}>
          Start another sprint
        </Button>
      }
      ai={{
        onAnalyze: analyze,
        state: aiState,
        hasKey: gemini.hasKey,
        model: gemini.model,
        loadingText: `Reviewing all ${SPRINT_COUNT} answers, pacing by section and the questions you missed...`,
      }}
    />
  );
}
