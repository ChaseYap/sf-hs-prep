import { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { useSmoothScroll } from '../hooks/useSmoothScroll.js';
import { finishIntro } from '../lib/introGate.js';
import { EXAMS, EXAM_IDS, MARBLE_GROUPS } from '../config/exams.js';
import { dayKey } from '../lib/progress.js';
import { useUi } from '../hooks/useSettings.js';
import { groupCountsFrom } from '../lib/jarGeometry.js';
import { MarbleJar } from '../components/MarbleJar.jsx';

const KIND = { practice: 'Practice', sprint: 'Sprint', custom: 'Custom test', full: 'Full test' };

function whenLabel(day) {
  const today = new Date();
  const d = new Date(`${day}T12:00:00`);
  if (day === dayKey(today)) return 'Today';
  const y = new Date(today);
  y.setDate(y.getDate() - 1);
  if (day === dayKey(y)) return 'Yesterday';
  const ageDays = (today - d) / 86400000;
  if (ageDays < 6.5) return d.toLocaleDateString(undefined, { weekday: 'long' });
  return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Home's load sequence plays once a visit, on the first Home (the app opens here). Coming back
// to Home later shows it at once. See .intro-* in index.css.
let introPlayed = false;
/** Class and delay step for one item of the load sequence (nothing once it has played). */
const introItem = (on, i) => (on ? { className: 'intro-item', style: { '--i': i } } : { className: '', style: undefined });

function Jar({ marbles, intro }) {
  const groups = groupCountsFrom(marbles);
  const total = Object.values(groups).reduce((a, b) => a + b, 0);
  const caption = introItem(intro, 0);
  return (
    <section aria-labelledby="jar-count" className="rounded-stage border border-line bg-surface px-6 pb-7 pt-8 sm:px-10">
      <div className={intro ? 'intro-jar' : ''}>
        <MarbleJar counts={groups} intro={intro} className="mx-auto w-full max-w-[18rem]" />
      </div>
      <div className={`mt-6 ${caption.className}`} style={caption.style}>
        <h2 id="jar-count" className="t-count">
          {plural(total, 'marble')}
        </h2>
        {total === 0 ? (
          <p className="mt-2 max-w-[40ch] text-ink-muted">Every right answer drops a marble in the jar, colored by its topic.</p>
        ) : (
          <ul className="mt-4 grid gap-x-6 gap-y-2 t-small sm:grid-cols-2">
            {MARBLE_GROUPS.map((g) => (
              <li key={g.id} className="flex items-center gap-2.5">
                <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.marble }} />
                <span className="flex-1">{g.label}</span>
                <span className="tnum font-semibold">{groups[g.id]}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}

export function Home({ progress, bank, onPractice, onOpenSettings, onOpenProgress, onProgressIntent }) {
  const { isTablet, reduceMotion } = useUi();
  const [intro] = useState(() => !introPlayed && !reduceMotion);
  useEffect(() => {
    introPlayed = true;
    if (!intro) {
      finishIntro();
      return;
    }
    // Background work waits until every part of the sequence has finished, or been cancelled
    // because she left Home early (lib/introGate.js).
    const parts = document.getAnimations().filter((a) => a.animationName?.startsWith('intro-'));
    Promise.allSettled(parts.map((a) => a.finished)).then(finishIntro);
  }, [intro]);
  useSmoothScroll();
  const item = (i) => introItem(intro, i);
  const { goal } = progress;
  const answered = progress.today.answered;
  const left = Math.max(0, goal - answered);
  const pct = Math.min(100, Math.round((answered / goal) * 100));
  const streak = progress.streakDays;
  const answeredToday = answered > 0;
  const recent = progress.sessions.slice(0, 5);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,11fr)_minmax(0,9fr)] lg:items-start lg:gap-14">
      <h1 className="sr-only">Home</h1>
      <Jar marbles={progress.marbles} intro={intro} />

      <div className="space-y-10 lg:pt-4">
        <section aria-labelledby="goal-title" {...item(1)}>
          <h2 id="goal-title" className="t-title">
            {answered} of {plural(goal, 'question')} today
          </h2>
          <div
            role="progressbar"
            aria-label="Daily goal"
            aria-valuemin={0}
            aria-valuemax={goal}
            aria-valuenow={Math.min(answered, goal)}
            className="mt-4 h-1.5 overflow-hidden rounded-full bg-surface-2"
          >
            <div className="h-full rounded-full bg-primary" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-3 t-small text-ink-muted">
            {left > 0 ? `${plural(left, 'more question')} to reach today's goal.` : 'Goal reached. Anything more is extra practice.'}{' '}
            <button type="button" onClick={onOpenSettings} className="text-button font-semibold text-primary underline-offset-4 hover:underline">
              Change goal
            </button>
          </p>
        </section>

        <section aria-label="Tracks" className={`grid gap-3 sm:grid-cols-2 ${item(2).className}`} style={item(2).style}>
          {EXAM_IDS.map((id) => (
            <button
              key={id}
              type="button"
              onClick={() => onPractice(id)}
              className={`press flex flex-col items-start rounded-soft border border-line bg-surface text-left hover:border-field ${isTablet ? 'p-6' : 'p-5'}`}
            >
              <span className="block t-heading">{EXAMS[id].label}</span>
              <span className="mb-auto mt-1 block t-small text-ink-muted">
                {EXAMS[id].tagline}. {plural(bank[id].length, 'question')} to practice.
              </span>
              <span className="mt-4 block font-semibold text-primary">Practice {EXAMS[id].label}</span>
            </button>
          ))}
        </section>

        <section aria-labelledby="streak-title" className={`flex items-start gap-3 ${item(3).className}`} style={item(3).style}>
          <Flame
            aria-hidden="true"
            size={28}
            strokeWidth={1.75}
            className="mt-0.5 shrink-0"
            style={streak > 0 ? { fill: 'var(--reward)', stroke: 'var(--reward-edge)' } : { stroke: 'var(--ink-muted)' }}
          />
          <div>
            <h2 id="streak-title" className="t-heading">
              {streak > 0 ? `${plural(streak, 'day')} in a row` : 'No streak yet'}
            </h2>
            <p className="mt-0.5 t-small text-ink-muted">
              {streak === 0
                ? 'Answer one question today to start one.'
                : answeredToday
                  ? 'You practiced today. Come back tomorrow to keep it going.'
                  : 'Answer one question today to keep it going.'}
            </p>
          </div>
        </section>

        <section aria-labelledby="recent-title" {...item(4)}>
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="recent-title" className="t-heading">
              Recent
            </h2>
            <button
              type="button"
              onClick={onOpenProgress}
              onPointerEnter={onProgressIntent}
              onPointerDown={onProgressIntent}
              onFocus={onProgressIntent}
              className={`t-small font-semibold text-primary underline-offset-4 hover:underline ${isTablet ? 'min-h-11' : 'min-h-8'}`}
            >
              See all progress
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="mt-2 t-small text-ink-muted">Your practice and tests will show up here.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line border-y border-line">
              {recent.map((s) => (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto_6.5rem] items-baseline gap-4 py-2.5 t-small">
                  <span className="font-semibold">
                    {KIND[s.kind]}, {EXAMS[s.exam].label}
                  </span>
                  <span className="tnum text-ink">
                    {s.correct} of {s.kind === 'practice' ? s.answered : s.total} right
                  </span>
                  <span className="text-right text-ink-muted">{whenLabel(s.day)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
