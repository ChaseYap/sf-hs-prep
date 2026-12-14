import { memo, useState } from 'react';
import { Check, Minus, X } from 'lucide-react';
import { sectionColor } from '../config/exams.js';
import { formatMinutes, formatSeconds, percent } from '../lib/format.js';
import { explanationOf } from '../lib/items.js';
import { m } from 'motion/react';
import { AiPanel } from './AiText.jsx';
import { Button, Notice, SectionTag, Segmented } from './ui.jsx';
import { CountUp, EASE_OUT, motionReady, useConfetti, useFirstShow } from './anim.jsx';
import { useSmoothScroll } from '../hooks/useSmoothScroll.js';

/** How long the score takes to count up; the section bars start filling after it. */
const COUNT_S = 0.6;

/**
 * A finished sprint or custom test, read as a report: the score, sections weakest first,
 * Gemini coach notes on request, then every question in order.
 * ai = { onAnalyze, state, hasKey, model, loadingText }
 * extra: more of the report after the sections (a full test's time by section).
 * reviewDefault: 'ALL' or 'WRONG', which review list shows first (a full test has nearly 300).
 */
export function ResultsReport({ title, details, report, simulated, primaryAction, ai, jar = null, runKey, extra = null, reviewDefault = 'ALL' }) {
  const [filter, setFilter] = useState(reviewDefault);
  // First time on this run's results: the score counts up, then the section bars fill one by
  // one, and 80% or better gets one small confetti burst (never for a simulated run).
  const intro = useFirstShow(runKey);
  useSmoothScroll();
  useConfetti(intro && !simulated && report.total > 0 && report.accuracy >= 80, COUNT_S * 1000 + 50);
  const wrong = report.items.filter((it) => !it.isCorrect).length;

  return (
    <article className="mx-auto max-w-5xl space-y-4">
      {simulated && <Notice tone="warning">Simulated: made by the dev HUD, not a real attempt. It adds no marbles and is not saved.</Notice>}

      <div className="rounded-soft border border-line bg-surface px-5 py-6 sm:px-8 sm:py-8">
        <header className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="t-title">{title}</h1>
            {details && <p className="mt-1 t-small text-ink-muted">{details}</p>}
          </div>
          {primaryAction}
        </header>

        <div className="mt-6 flex flex-wrap items-end gap-x-12 gap-y-4">
          <h2 className="t-display tnum">
            <CountUp value={report.correct} play={intro} duration={COUNT_S} /> <span className="t-title text-ink-muted">of {report.total}</span>
          </h2>
          <dl className="flex flex-wrap gap-x-10 gap-y-3 pb-1.5">
            {[
              ['Score', `${report.accuracy}% right`],
              ['Time', report.totalElapsed >= 3600 ? formatMinutes(report.totalElapsed) : `${formatSeconds(report.totalElapsed)} in total`],
              ['Pace', `${report.avgPace} s a question`],
            ].map(([k, v]) => (
              <div key={k}>
                <dt className="t-small text-ink-muted">{k}</dt>
                <dd className="t-heading tnum">{v}</dd>
              </div>
            ))}
          </dl>
          {jar && <div className="lg:ml-auto">{jar}</div>}
        </div>

        <section aria-labelledby="by-section-title" className="mt-8 border-t border-line pt-6">
          <h2 id="by-section-title" className="t-heading">
            By section, weakest first
          </h2>
          <ul className="mt-2">
            {report.sections.map((sec, i) => {
              const pct = percent(sec.correct, sec.total);
              return (
                <li
                  key={sec.section}
                  className="grid grid-cols-[1fr_auto_auto] items-center gap-x-5 gap-y-1.5 border-b border-line py-2.5 t-small last:border-0 sm:grid-cols-[14rem_1fr_auto_auto_auto]"
                >
                  <SectionTag section={sec.section} />
                  <div aria-hidden="true" className="order-last col-span-3 h-2 rounded-tight bg-surface-2 sm:order-none sm:col-span-1">
                    {/* scaleX, not width: the fill is a transform */}
                    <m.div
                      className="h-full origin-left rounded-tight"
                      style={{ background: sectionColor(sec.section) }}
                      initial={intro && motionReady() ? { scaleX: 0 } : false}
                      animate={{ scaleX: pct / 100 }}
                      transition={{ duration: 0.3, ease: EASE_OUT, delay: COUNT_S + i * 0.1 }}
                    />
                  </div>
                  <span className="tnum">
                    {sec.correct} of {sec.total}
                  </span>
                  <span className="w-12 text-right font-semibold tnum">{pct}%</span>
                  <span className="hidden text-ink-muted tnum sm:inline">{Math.round(sec.seconds / sec.total)} s a question</span>
                </li>
              );
            })}
          </ul>
        </section>

        {extra}

        {ai && (
          <section aria-labelledby="coach-title" className="mt-8 border-t border-line pt-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 id="coach-title" className="t-heading">
                  Coach notes
                </h2>
                <p className="mt-0.5 t-small text-ink-muted">Gemini looks at your misses and pacing and suggests what to practice next.</p>
              </div>
              <Button onClick={ai.onAnalyze} disabled={ai.state?.loading}>
                {ai.state?.loading ? 'Analyzing...' : ai.hasKey ? 'Analyze with AI' : 'Analyze with AI (add key)'}
              </Button>
            </div>
            <AiPanel title={`Gemini coach (${ai.model})`} state={ai.state} loadingText={ai.loadingText} />
          </section>
        )}

        <section aria-labelledby="review-title" className="mt-8 border-t border-line pt-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 id="review-title" className="t-heading">
              Review
            </h2>
            <Segmented
              label="Show questions"
              value={filter}
              onChange={setFilter}
              options={[
                ['ALL', `All ${report.total}`],
                ['WRONG', `Wrong only (${wrong})`],
              ]}
            />
          </div>
          <ReviewList items={report.items} wrongOnly={filter === 'WRONG'} />
        </section>
      </div>
    </article>
  );
}

/**
 * Every question of the run, in order. Memoized on the report's items, so the re-render when the
 * test is saved (just after the results first appear) skips these 30 rows.
 */
const ReviewList = memo(function ReviewList({ items, wrongOnly }) {
  const shown = wrongOnly ? items.filter((it) => !it.isCorrect) : items;
  if (shown.length === 0) return <p className="mt-4 text-ink-muted">No wrong answers on this one.</p>;
  return (
    <ol className="mt-2">
      {shown.map(({ idx, q, picked, isCorrect, timeSec }) => {
        const unanswered = picked === undefined;
        const Icon = isCorrect ? Check : unanswered ? Minus : X;
        return (
          <li key={q.id} className="review-row grid grid-cols-[2rem_1fr] gap-x-3 border-b border-line py-3.5 last:border-0">
            <span className="pt-px t-small tnum text-ink-muted">{idx + 1}</span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className={`inline-flex items-center gap-1.5 t-small font-semibold ${isCorrect ? 'text-success' : 'text-error'}`}>
                  <Icon aria-hidden="true" size={16} strokeWidth={2.75} />
                  {isCorrect ? 'Right' : unanswered ? 'Not answered' : 'Wrong'}
                </span>
                <SectionTag section={q.section} />
                <span className="ml-auto t-small tnum text-ink-muted">{timeSec} s</span>
              </div>
              <p className="mt-1.5 max-w-[68ch] whitespace-pre-line font-medium">{q.prompt}</p>
              <p className="mt-1 t-small">
                {unanswered ? 'You left this one blank.' : <>Your answer: <strong>{q.options[picked]}</strong>.</>}
                {!isCorrect && (
                  <>
                    {' '}
                    The answer is <strong className="text-success">{q.options[q.correctIndex]}</strong>.
                  </>
                )}
              </p>
              <p className="mt-1 max-w-[68ch] t-small text-ink-muted">{explanationOf(q)}</p>
            </div>
          </li>
        );
      })}
    </ol>
  );
});
