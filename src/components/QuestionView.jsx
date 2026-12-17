import { useRef } from 'react';
import { X } from 'lucide-react';
import { m } from 'motion/react';
import { useUi } from '../hooks/useSettings.js';
import { DrawnCheck, SPRING_PRESS } from './anim.jsx';
import { LETTERS } from '../lib/format.js';
import { ORIGINS, explanationOf } from '../lib/items.js';
import { SectionTag } from './ui.jsx';

/** Passage text in an inset panel, under 64 characters a line; **word** marks the target word. */
export function Passage({ text, className = '' }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <section aria-label="Passage" className={`max-w-[64ch] rounded-soft bg-surface-2 px-5 py-4 leading-[1.65] ${className}`}>
      <p>
        {parts.map((p, i) =>
          p.startsWith('**') && p.endsWith('**') ? (
            <strong key={i} className="rounded-tight bg-[color-mix(in_srgb,var(--primary)_16%,transparent)] px-1 font-bold text-ink">
              {p.slice(2, -2)}
            </strong>
          ) : (
            <span key={i}>{p}</span>
          ),
        )}
      </p>
    </section>
  );
}

// Each answer state changes the edge, the background and the letter key; right and wrong
// also add an icon and a word, so color is never the only cue.
// A 1 px hairline at rest; an answered state doubles it with an inset ring, so nothing shifts.
const STATE = {
  idle: { box: 'border-line bg-surface hover:border-field', key: 'border border-line text-ink' },
  picked: { box: 'border-primary bg-tint-primary shadow-[inset_0_0_0_1px_var(--primary)]', key: 'bg-primary text-primary-ink' },
  correct: { box: 'border-success bg-tint-success shadow-[inset_0_0_0_1px_var(--success)]', key: 'bg-success text-surface' },
  wrong: { box: 'border-error bg-tint-error shadow-[inset_0_0_0_1px_var(--error)]', key: 'bg-error text-surface' },
  dim: { box: 'border-line bg-surface text-ink-muted', key: 'border border-line text-ink-muted' },
};

// Her pick presses in (a spring, about 150 ms); a wrong pick shakes (250 ms). The right answer's
// check draws in, after the shake when she missed. Nothing moves on mount, only on her answer.
const MOTION = {
  rest: { scale: 1, x: 0 },
  pressed: { scale: [0.97, 1], x: 0, transition: SPRING_PRESS },
  wrong: { scale: 1, x: [0, -7, 7, -5, 5, -2, 0], transition: { duration: 0.25, ease: 'easeInOut' } },
};

function OptionButton({ index, text, state, mine, onSelect, disabled }) {
  const { isTablet } = useUi();
  const s = STATE[state];
  const mountedAs = useRef(state);
  const variant = state === 'wrong' ? 'wrong' : mine && (state === 'picked' || state === 'correct') ? 'pressed' : 'rest';
  return (
    <m.button
      type="button"
      data-option={index}
      aria-pressed={state === 'picked' ? true : state === 'idle' ? false : undefined}
      disabled={disabled}
      onClick={() => onSelect(index)}
      initial={false}
      animate={variant}
      variants={MOTION}
      className={`flex w-full items-center gap-4 rounded-soft border text-left transition-[background-color,border-color,box-shadow] duration-150 disabled:cursor-default ${isTablet ? 'min-h-16 px-4 py-3' : 'min-h-14 px-3.5 py-2.5'} ${s.box}`}
    >
      <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full t-small font-bold transition-colors duration-150 ${s.key}`}>{LETTERS[index]}</span>
      <span className="flex-1">{text}</span>
      {state === 'correct' && (
        <span className="inline-flex shrink-0 items-center gap-1.5 t-small font-semibold text-success">
          <DrawnCheck draw={mountedAs.current !== 'correct'} delay={mine ? 0.05 : 0.24} />
          Correct
        </span>
      )}
      {state === 'wrong' && (
        <span className="inline-flex shrink-0 items-center gap-1.5 t-small font-semibold text-error">
          <X aria-hidden="true" size={18} strokeWidth={2.75} />
          Your answer
        </span>
      )}
    </m.button>
  );
}

/** After an instant-feedback answer: right or wrong (icon and words), then the explanation. */
export function Feedback({ q, picked }) {
  const right = picked === q.correctIndex;
  return (
    <div className="rounded-soft bg-surface-2 px-5 py-4" aria-live="polite">
      <p className={`flex items-center gap-2 font-semibold ${right ? 'text-success' : 'text-error'}`}>
        {right ? <DrawnCheck size={20} delay={0.1} /> : <X aria-hidden="true" size={20} strokeWidth={2.75} />}
        {right ? 'Correct' : `Not quite. The answer is ${LETTERS[q.correctIndex]}.`}
      </p>
      <p className="mt-2 max-w-[64ch]">{explanationOf(q)}</p>
    </div>
  );
}

/**
 * One question: topic, difficulty and source; optional passage; prompt; four options.
 * reveal=true shows right/wrong (instant feedback); otherwise only the picked option is marked.
 */
export function QuestionView({ q, selected, reveal = false, locked = false, onSelect, showSource = true, metaRight = null }) {
  const { isTablet } = useUi();
  const sideBySide = Boolean(q.passage) && isTablet;

  const stateFor = (i) => {
    if (reveal) {
      if (i === q.correctIndex) return 'correct';
      if (i === selected) return 'wrong';
      return 'dim';
    }
    return i === selected ? 'picked' : 'idle';
  };

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
          <SectionTag section={q.section} />
          <span className="t-small text-ink-muted">{q.difficulty}</span>
          {showSource && (
            <span className="t-small text-ink-muted" title={q.sourceNote ? `Source: ${q.sourceNote}` : undefined}>
              {ORIGINS[q.origin] || ORIGINS.practice}
            </span>
          )}
        </div>
        {metaRight}
      </div>

      <div className={sideBySide ? 'grid items-start gap-8 md:grid-cols-12' : ''}>
        {q.passage && <Passage text={q.passage} className={sideBySide ? 'md:sticky md:top-4 md:col-span-6' : 'mb-6'} />}
        <div className={sideBySide ? 'md:col-span-6' : ''}>
          <h2 className="mb-6 max-w-[60ch] whitespace-pre-line t-question">{q.prompt}</h2>
          <div className="grid gap-3" role="group" aria-label="Answer choices">
            {q.options.map((opt, i) => (
              <OptionButton key={i} index={i} text={opt} state={stateFor(i)} mine={i === selected} onSelect={onSelect} disabled={locked} />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
