import { useState } from 'react';
import { StreakFlame } from '../components/StreakFlame.jsx';
import { EXAMS } from '../config/exams.js';
import { useUi } from '../hooks/useSettings.js';
import { optionFromKey, shouldYieldToFocused, useModeInput } from '../lib/input.js';
import { askWhyPrompt } from '../lib/ai/prompts.js';
import { ORIGINS, ORIGIN_IDS } from '../lib/items.js';
import { Feedback, QuestionView } from '../components/QuestionView.jsx';
import { AiPanel } from '../components/AiText.jsx';
import { JarCorner } from '../components/jar/JarCorner.jsx';
import { Button, inputBase } from '../components/ui.jsx';
import { Panel, QuestionSwap, Steady } from '../components/TestChrome.jsx';
import { Reveal } from '../components/anim.jsx';

const selectClass = `${inputBase} py-1.5 t-small`;

/**
 * This visit's share of right answers (once she has answered one), then the run of right answers,
 * outside the question column, under the marble jar (which counts every right answer).
 */
function Corner({ stats, jar, columnPx }) {
  const pct = stats.answered ? Math.round((stats.correct / stats.answered) * 100) : null;
  return (
    <JarCorner jar={jar} columnPx={columnPx}>
      <div className="flex items-center gap-4">
        {pct !== null && (
          <p className="border-r border-line pr-4">
            <span className="block font-display text-[1.75rem] font-[600] leading-none tracking-[-0.03em] tnum">{pct}%</span>
            <span className="mt-1 block text-ink-muted">correct</span>
          </p>
        )}
        <div>
          <StreakLines stats={stats} />
        </div>
      </div>
    </JarCorner>
  );
}

function StreakLines({ stats }) {
  return (
    <>
      <p className="flex items-center gap-1.5 font-semibold">
        <StreakFlame streak={stats.streak} />
        <span className="tnum">{stats.answered ? `${stats.streak} in a row` : 'No answers yet'}</span>
      </p>
      <p className="tnum text-ink-muted">
        {stats.answered ? `${stats.correct} of ${stats.answered} right, best run ${stats.bestStreak}` : 'Right answers in a row count up here'}
      </p>
    </>
  );
}

export function InfinitePractice({ practice, total, jarLog, marbleCounts, exam, gemini, requireKey }) {
  const { isTablet } = useUi();
  const { current, selected } = practice;
  const [why, setWhy] = useState({ id: null, loading: false, text: '', error: '' });
  const whyState = why.id === current?.id ? why : null;
  const answered = selected !== null;

  useModeInput({
    onKey: (e) => {
      if (shouldYieldToFocused(e)) return;
      const opt = optionFromKey(e);
      if (opt !== null && !answered) {
        e.preventDefault();
        practice.answer(opt);
      } else if ((e.key === 'Enter' || e.key === ' ') && answered) {
        e.preventDefault();
        practice.next();
      }
    },
    onSwipeLeft: () => answered && practice.next(),
  });

  const filters = (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-line pb-4 t-small">
      <div className="flex items-center gap-2">
        <label htmlFor="practice-topic" className="font-semibold">
          Topic
        </label>
        <select id="practice-topic" className={selectClass} value={practice.sectionFilter} onChange={(e) => practice.setSectionFilter(e.target.value)}>
          {practice.sections.map((sec) => (
            <option key={sec} value={sec}>
              {sec === 'ALL' ? `All ${EXAMS[exam].label} topics (${practice.total})` : `${sec} (${practice.sectionCounts[sec] || 0})`}
            </option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-2">
        <label htmlFor="practice-source" className="font-semibold">
          Source
        </label>
        <select id="practice-source" className={selectClass} value={practice.originFilter} onChange={(e) => practice.setOriginFilter(e.target.value)}>
          <option value="ALL">All sources ({practice.sectionTotal})</option>
          {ORIGIN_IDS.map((o) => (
            <option key={o} value={o} disabled={!practice.originCounts[o] && practice.originFilter !== o}>
              {ORIGINS[o]} ({practice.originCounts[o] || 0})
            </option>
          ))}
        </select>
      </div>
    </div>
  );

  // Wider column only when a passage sits beside the question (tablet layout).
  const wideColumn = !!current?.passage && isTablet;
  const columnWidth = wideColumn ? 'max-w-5xl' : 'max-w-[46rem]';
  const column = (children) => (
    <>
      <Panel className={`mx-auto ${columnWidth}`}>
        <Steady>{filters}</Steady>
        {children}
      </Panel>
      <Corner stats={practice.stats} jar={{ total, log: jarLog, counts: marbleCounts, exam }} columnPx={wideColumn ? 1024 : 736} />
    </>
  );

  if (!current) {
    return column(
      <>
        <div className="pt-6">
          <h1 className="t-heading">No {practice.originFilter === 'ALL' ? '' : `${ORIGINS[practice.originFilter]} `}questions here yet</h1>
          <p className="mt-1 text-ink-muted">Pick another topic, or show questions from every source.</p>
          <div className="mt-5 flex flex-wrap gap-2">
            {practice.originFilter !== 'ALL' && <Button onClick={() => practice.setOriginFilter('ALL')}>Show all sources</Button>}
            {practice.sectionFilter !== 'ALL' && <Button onClick={() => practice.setSectionFilter('ALL')}>Show all topics</Button>}
          </div>
        </div>
      </>,
    );
  }

  const askWhy = async () => {
    if (!requireKey() || !answered) return;
    const id = current.id;
    setWhy({ id, loading: true, text: '', error: '' });
    try {
      const { text } = await gemini.run(askWhyPrompt(exam, current, selected), { maxOutputTokens: 1200 });
      setWhy((w) => (w.id === id ? { id, loading: false, text, error: '' } : w));
    } catch (err) {
      setWhy((w) => (w.id === id ? { id, loading: false, text: '', error: err.message || 'Could not reach Gemini.' } : w));
    }
  };

  return column(
    <>
      <h1 className="sr-only">Practice, {EXAMS[exam].label}</h1>
      <QuestionSwap id={current.id} className="pt-6">
        <QuestionView
          q={current}
          selected={selected}
          reveal={answered}
          locked={answered}
          onSelect={practice.answer}
          metaRight={
            <span className="t-small tnum text-ink-muted">
              Question {practice.cardNumber} of {practice.pool.length}
            </span>
          }
        />

        {!answered && (
          <p className="mt-5 t-small text-ink-muted">
            {isTablet ? 'Tap an answer to check it. Swipe left for the next question.' : 'Press A to D (or 1 to 4) to answer, then Enter for the next question.'}
          </p>
        )}

        {answered && (
          <Reveal delay={selected === current.correctIndex ? 0.05 : 0.15} className="mt-6">
            <Feedback q={current} picked={selected} />

            <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
              <Button onClick={askWhy} disabled={whyState?.loading}>
                {whyState?.loading ? 'Asking Gemini...' : gemini.hasKey ? 'Ask AI why' : 'Ask AI why (add key)'}
              </Button>
              <Button variant="primary" onClick={practice.next} className="ml-auto">
                Next question
              </Button>
            </div>

            <AiPanel title={`Gemini tutor (${gemini.model})`} state={whyState} loadingText="Looking at your answer and working out a shortcut..." />
          </Reveal>
        )}
      </QuestionSwap>
    </>,
  );
}
