import { testId, testMarbles, totalMarbles } from '../lib/progress.js';

/**
 * How she is doing, in the corner while she works (Practice, Adaptive, an untimed custom test).
 * On wide screens it sits in the bottom-right corner, raised above the "Powered by Netlify" badge
 * that Netlify's free plan adds to the same corner (about 56 px tall with its margin); narrower,
 * it follows the question column.
 */
export function CornerStats({ label, children }) {
  return (
    <aside aria-label={label} className="mx-auto mt-8 max-w-[46rem] t-small xl:fixed xl:bottom-20 xl:right-6 xl:mt-0 xl:max-w-[17rem]">
      <div className="border-t border-line pt-3 xl:rounded-soft xl:border xl:bg-surface xl:px-4 xl:py-3">{children}</div>
    </aside>
  );
}

/**
 * Right answers in all after a finished sprint or test, and how many this one added; nothing for
 * a simulated (dev HUD) run. The test is saved just after the results first render (App's
 * effect); until then the total adds this test's right answers itself, so the number is the same
 * before and after the save.
 */
export function TestTally({ kind, state, progress }) {
  if (state.meta.simulated || !state.questions.length) return null;
  const earned = totalMarbles(testMarbles(state.questions, state.answers));
  const saved = progress.marbleTotal;
  const total = progress.sessions.some((s) => s.id === testId(kind, state.startedAt)) ? saved : saved + earned;
  return (
    <div>
      <p className="t-small text-ink-muted">Right answers in all</p>
      <p className="t-heading tnum">
        {total} <span className="t-small font-normal text-ink-muted">(+{earned} here)</span>
      </p>
    </div>
  );
}
