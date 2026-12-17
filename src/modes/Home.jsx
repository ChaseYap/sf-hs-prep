import { useEffect, useState } from 'react';
import { Flame } from 'lucide-react';
import { useSmoothScroll } from '../hooks/useSmoothScroll.js';
import { useReveal } from '../hooks/useReveal.js';
import { finishIntro } from '../lib/introGate.js';
import { EXAMS, EXAM_IDS, MARBLE_GROUPS } from '../config/exams.js';
import { dayKey } from '../lib/progress.js';
import { useUi } from '../hooks/useSettings.js';
import { groupCountsFrom } from '../lib/jarGeometry.js';
import { HeroJar } from '../components/hero/HeroJar.jsx';
import { CountUp } from '../components/anim.jsx';
import { CardLight } from '../components/pointerFx.jsx';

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

export function Home({ progress, bank, exam, onPractice, onOpenSettings, onOpenProgress, onProgressIntent }) {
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
  const reveal = useReveal();
  const item = (i) => introItem(intro, i);
  const groups = groupCountsFrom(progress.marbles);
  const total = Object.values(groups).reduce((a, b) => a + b, 0);
  const { goal } = progress;
  const answered = progress.today.answered;
  const left = Math.max(0, goal - answered);
  const pct = Math.min(100, Math.round((answered / goal) * 100));
  const streak = progress.streakDays;
  const answeredToday = answered > 0;
  const recent = progress.sessions.slice(0, 5);
  const hero = item(0);

  return (
    <div>
      <h1 className="sr-only">Home</h1>

      {/* ---- hero: the jar, its count, today's goal */}
      <section aria-labelledby="jar-count" className="grid items-center gap-x-12 gap-y-6 md:grid-cols-12">
        <div className="md:col-span-7 md:order-2">
          <div className={`mx-auto w-full max-w-[22rem] sm:max-w-[26rem] md:max-w-none ${intro ? 'intro-jar' : ''}`}>
            <HeroJar counts={groups} intro={intro} />
          </div>
        </div>

        <div className="md:col-span-5 md:order-1">
          <div className={hero.className} style={hero.style}>
            <h2 id="jar-count">
              <span className={`t-hero ${intro ? 'intro-mask' : 'block'}`}>
                <span className={intro ? 'intro-line' : 'block'}>
                  <CountUp value={total} play={intro} duration={0.6} delay={0.15} />
                </span>
              </span>
              <span className={`mt-3 t-title ${intro ? 'intro-mask' : 'block'}`}>
                <span className={intro ? 'intro-line' : 'block'} style={{ '--i': 1 }}>
                  {total === 1 ? ' marble' : ' marbles'}
                </span>
              </span>
            </h2>
            {total === 0 ? (
              <p className="mt-6 max-w-[34ch] text-ink-muted">Every right answer drops a marble in the jar, colored by its topic.</p>
            ) : (
              <ul className="mt-7 grid max-w-[26rem] gap-y-2 t-small">
                {MARBLE_GROUPS.map((g) => (
                  <li key={g.id} className="flex items-center gap-3 border-b border-line pb-2 last:border-b-0">
                    <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: g.marble }} />
                    <span className="flex-1">{g.label}</span>
                    <span className="tnum font-semibold">{groups[g.id]}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <section aria-labelledby="goal-title" className={`mt-10 ${item(1).className}`} style={item(1).style}>
            <h2 id="goal-title" className="t-heading">
              {answered} of {plural(goal, 'question')} today
            </h2>
            <div
              role="progressbar"
              aria-label="Daily goal"
              aria-valuemin={0}
              aria-valuemax={goal}
              aria-valuenow={Math.min(answered, goal)}
              className="mt-3 h-[3px] max-w-[26rem] overflow-hidden rounded-full bg-line"
            >
              <div className="h-full origin-left rounded-full bg-primary" style={{ transform: `scaleX(${pct / 100})` }} />
            </div>
            <p className="mt-3 t-small text-ink-muted">
              {left > 0 ? `${plural(left, 'more question')} to reach today's goal.` : 'Goal reached. Anything more is extra practice.'}{' '}
              <button type="button" onClick={onOpenSettings} className="text-button u-link font-semibold text-primary">
                Change goal
              </button>
            </p>
          </section>
        </div>
      </section>

      {/* ---- tracks */}
      <section aria-label="Tracks" className={`mt-16 grid gap-4 sm:grid-cols-2 md:mt-20 ${item(2).className}`} style={item(2).style}>
        {EXAM_IDS.map((id) => {
          const current = id === exam;
          return (
            <CardLight
              key={id}
              as="button"
              type="button"
              onClick={() => onPractice(id)}
              data-cursor="Start"
              className={`press group flex min-h-[13rem] flex-col items-start rounded-stage border bg-surface text-left ${
                current ? 'border-field' : 'border-line hover:border-field'
              } ${isTablet ? 'p-8' : 'p-7 sm:p-8'}`}
            >
              <span className="block t-title">{EXAMS[id].label}</span>
              <span className="mb-auto mt-2 block max-w-[32ch] t-small text-ink-muted">
                {EXAMS[id].tagline}. {plural(bank[id].length, 'question')} to practice.
              </span>
              <span
                className={`mt-8 inline-flex min-h-11 items-center rounded-full px-5 text-base font-semibold transition-colors duration-[180ms] ${
                  current ? 'bg-primary text-primary-ink' : 'border border-line text-ink group-hover:border-field'
                }`}
              >
                Practice {EXAMS[id].label}
              </span>
            </CardLight>
          );
        })}
      </section>

      {/* ---- streak and recent */}
      <div className="mt-16 grid gap-12 md:mt-20 md:grid-cols-12">
        <section
          aria-labelledby="streak-title"
          ref={intro ? undefined : reveal}
          className={`flex items-start gap-4 md:col-span-5 ${item(3).className}`}
          style={item(3).style}
        >
          <Flame
            aria-hidden="true"
            size={30}
            strokeWidth={1.5}
            className="mt-1 shrink-0"
            style={streak > 0 ? { fill: 'var(--reward)', stroke: 'var(--reward-edge)' } : { stroke: 'var(--ink-muted)' }}
          />
          <div>
            <h2 id="streak-title" className="t-heading">
              {streak > 0 ? `${plural(streak, 'day')} in a row` : 'No streak yet'}
            </h2>
            <p className="mt-1 t-small text-ink-muted">
              {streak === 0
                ? 'Answer one question today to start one.'
                : answeredToday
                  ? 'You practiced today. Come back tomorrow to keep it going.'
                  : 'Answer one question today to keep it going.'}
            </p>
          </div>
        </section>

        <section aria-labelledby="recent-title" ref={intro ? undefined : reveal} className={`md:col-span-7 ${item(4).className}`} style={item(4).style}>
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
              className={`u-link t-small font-semibold text-primary ${isTablet ? 'min-h-11' : 'min-h-8'}`}
            >
              See all progress
            </button>
          </div>
          {recent.length === 0 ? (
            <p className="mt-2 t-small text-ink-muted">Your practice and tests will show up here.</p>
          ) : (
            <ul className="mt-3 divide-y divide-line border-y border-line">
              {recent.map((s) => (
                <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto_6.5rem] items-baseline gap-4 py-3 t-small">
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
