// Shared pieces for practice and tests: the question panel, top bar with timer ring, question grid,
// prev/next row.
import { useContext } from 'react';
import { Check, Hourglass, X } from 'lucide-react';
import { m } from 'motion/react';
import { useUi } from '../hooks/useSettings.js';
import { formatSeconds } from '../lib/format.js';
import { SLOW_QUESTION_SECONDS } from '../config/exams.js';
import { Button } from './ui.jsx';
import { EASE_OUT, PanelLayout, motionReady } from './anim.jsx';

/**
 * The question panel. When its content grows or shrinks (the explanation opening, a longer
 * question), it animates the change as a layout animation: Motion scales the panel and
 * counter-scales the children marked `layout`, and overflow-clip hides what hasn't opened yet.
 * Nothing animates height directly. `calm` (timed tests) and reduced motion turn the layout
 * animation off, so the panel simply takes its new size.
 * The corner radius is set in `style` so Motion can keep it round while the panel scales.
 */
export function Panel({ calm = false, dep, className = '', children }) {
  const { reduceMotion } = useUi();
  const still = calm || reduceMotion;
  return (
    <PanelLayout.Provider value={{ dep, still, calm }}>
      <m.div
        layout={!still}
        layoutDependency={dep}
        transition={{ layout: { duration: 0.24, ease: EASE_OUT } }}
        style={{ borderRadius: 12 }}
        className={`overflow-clip border border-line bg-surface px-5 py-6 sm:px-8 sm:py-8 ${className}`}
      >
        {children}
      </m.div>
    </PanelLayout.Provider>
  );
}

/** One question's content. A new question glides in; in timed tests it only fades in briefly. */
export function QuestionSwap({ id, className = '', children }) {
  const { dep, still, calm } = useContext(PanelLayout);
  return (
    <m.div
      key={id}
      layout={still ? false : 'position'}
      layoutDependency={dep}
      initial={!motionReady() ? false : calm ? { opacity: 0.4 } : { opacity: 0, x: 18 }}
      animate={{ opacity: 1, x: 0 }}
      transition={{ duration: calm ? 0.12 : 0.24, ease: EASE_OUT }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** A panel child that stays still while the panel resizes (counter-scaled). */
export function Steady({ className = '', children }) {
  const { dep, still } = useContext(PanelLayout);
  return (
    <m.div layout={still ? false : 'position'} layoutDependency={dep} className={className}>
      {children}
    </m.div>
  );
}

/** Tests use the same column as practice; wider only for a passage beside the question (tablet). */
export function TestColumn({ q, top, children, footer, calm = false, dep }) {
  const { isTablet } = useUi();
  const width = q?.passage && isTablet ? 'max-w-5xl' : 'max-w-[46rem]';
  return (
    <div className={`mx-auto ${width} space-y-5`}>
      {top}
      <Panel calm={calm} dep={dep ?? q?.id}>
        <QuestionSwap id={q?.id}>{children}</QuestionSwap>
        {footer && <Steady>{footer}</Steady>}
      </Panel>
    </div>
  );
}

/**
 * Time left as a ring: ink, then warning under 25%, then error under 10% (or the test's own
 * low-time mark). The digits beside it always say the same thing, so color is never the only cue.
 */
function TimerRing({ secondsLeft, totalSeconds, lowTimeAt }) {
  const { reduceMotion } = useUi();
  const frac = totalSeconds > 0 ? Math.max(0, Math.min(1, secondsLeft / totalSeconds)) : 0;
  // The clock ticks once a second; the arc glides between ticks (a 34 px ring, paint only).
  const glide = reduceMotion ? undefined : { transition: 'stroke-dashoffset 1s linear, stroke 200ms ease-out' };
  const tone = frac < 0.1 || secondsLeft <= lowTimeAt ? 'error' : frac < 0.25 ? 'warning' : 'ink';
  const r = 14;
  const c = 2 * Math.PI * r;
  return (
    <span className="inline-flex items-center gap-2">
      <svg width="34" height="34" viewBox="0 0 34 34" aria-hidden="true" className="-rotate-90">
        <circle cx="17" cy="17" r={r} fill="none" stroke="var(--border)" strokeWidth="4" />
        <circle
          cx="17"
          cy="17"
          r={r}
          fill="none"
          stroke={`var(--${tone})`}
          strokeWidth="4"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - frac)}
          style={glide}
        />
      </svg>
      <span role="timer" aria-label={`Time left ${formatSeconds(secondsLeft)}`} className={`t-heading tnum transition-colors duration-200 ${tone === 'error' ? 'text-error' : ''}`}>
        {formatSeconds(secondsLeft)}
      </span>
    </span>
  );
}

export function TestTopBar({ label, answered, total, qSeconds, timed, secondsLeft, totalSeconds, lowTimeAt, onSubmit, submitLabel = 'Submit test' }) {
  const slow = qSeconds > SLOW_QUESTION_SECONDS;
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
      <div>
        <p className="t-heading tnum">{label}</p>
        <p className="t-small tnum text-ink-muted">
          {answered} of {total} answered
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <span className={`inline-flex items-center gap-1.5 t-small tnum ${slow ? 'font-semibold text-ink' : 'text-ink-muted'}`}>
          {slow && <Hourglass aria-hidden="true" size={16} strokeWidth={2.25} className="text-warning" />}
          This question {qSeconds} s
        </span>
        {timed ? (
          <TimerRing secondsLeft={secondsLeft} totalSeconds={totalSeconds} lowTimeAt={lowTimeAt} />
        ) : (
          <span className="t-small text-ink-muted">Untimed</span>
        )}
        <Button onClick={onSubmit}>{submitLabel}</Button>
      </div>
    </div>
  );
}

/**
 * Numbered grid. Unanswered bubbles are outlined, answered ones filled. With instant feedback,
 * graded bubbles add a check or cross beside the number, not only green or red.
 * `offset`: where `questions` start in the whole test (a full test shows one section at a time);
 * `idx`, `answers` and `onGo` use whole-test indexes, the numbers shown count from 1.
 */
export function QuestionNavigator({ questions, idx, answers, onGo, correctness = false, offset = 0 }) {
  const { isTablet } = useUi();
  return (
    <nav aria-label="Questions" className="flex flex-wrap gap-1.5">
      {questions.map((q, n) => {
        const i = offset + n;
        const ans = answers[i];
        const done = ans !== undefined;
        let cls = 'border border-field bg-surface text-ink-muted hover:text-ink';
        let status = 'unanswered';
        let Icon = null;
        if (done && correctness) {
          const right = ans === q.correctIndex;
          cls = right ? 'bg-success text-surface' : 'bg-error text-surface';
          status = right ? 'correct' : 'wrong';
          Icon = right ? Check : X;
        } else if (done) {
          cls = 'bg-ink text-surface';
          status = 'answered';
        }
        const current = i === idx;
        return (
          <button
            key={q.id}
            type="button"
            onClick={() => onGo(i)}
            aria-current={current ? 'step' : undefined}
            aria-label={`Question ${n + 1}, ${status}`}
            className={`press inline-flex ${isTablet ? 'h-11 min-w-11' : 'h-8 min-w-8'} items-center justify-center gap-0.5 rounded-tight px-1.5 t-small font-semibold tnum ${cls} ${
              current ? 'ring-2 ring-accent ring-offset-2 ring-offset-bg' : ''
            }`}
          >
            {n + 1}
            {Icon && <Icon aria-hidden="true" size={12} strokeWidth={3} />}
          </button>
        );
      })}
    </nav>
  );
}

export function PrevNext({ idx, total, onGo, onFinish, finishLabel }) {
  return (
    <div className="mt-8 flex items-center justify-between gap-3 border-t border-line pt-5">
      <Button onClick={() => onGo(idx - 1)} disabled={idx === 0}>
        Previous
      </Button>
      {idx < total - 1 ? (
        <Button variant="primary" onClick={() => onGo(idx + 1)}>
          Next question
        </Button>
      ) : (
        <Button variant="primary" onClick={onFinish}>
          {finishLabel}
        </Button>
      )}
    </div>
  );
}
