import { useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { useSmoothScroll } from '../hooks/useSmoothScroll.js';
import { useReveal } from '../hooks/useReveal.js';
import { finishIntro } from '../lib/introGate.js';
import { EXAMS, EXAM_IDS } from '../config/exams.js';
import { dayKey } from '../lib/progress.js';
import { useUi } from '../hooks/useSettings.js';
import { HeroStage } from '../components/hero/HeroStage.jsx';
import { CountUp } from '../components/anim.jsx';
import { Button } from '../components/ui.jsx';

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

/**
 * Whether the numbers in a section should count up: with the load sequence when the section is
 * on the first screen, otherwise as it scrolls into view (when useReveal raises it).
 */
function useCountPlay(intro) {
  const ref = useRef(null);
  const { reduceMotion } = useUi();
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || reduceMotion || typeof IntersectionObserver === 'undefined') return undefined;
    if (el.getBoundingClientRect().top < window.innerHeight) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setPlay(intro);
      return undefined;
    }
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting) return;
        setPlay(true);
        io.disconnect();
      },
      { rootMargin: '0px 0px -8% 0px' },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [intro, reduceMotion]);
  return [ref, play];
}

export function Home({ progress, bank, exam, onPractice, onNavigate, onOpenSettings, onOpenProgress, onProgressIntent }) {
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
  const [todayRef, countPlay] = useCountPlay(intro);
  const item = (i) => introItem(intro, i);
  const { goal } = progress;
  const answered = progress.today.answered;
  const left = Math.max(0, goal - answered);
  const pct = Math.min(100, Math.round((answered / goal) * 100));
  const streak = progress.streakDays;
  const right = progress.marbleTotal;
  const recent = progress.sessions.slice(0, 5);
  const label = EXAMS[exam].label;
  const lede =
    exam === 'STAR'
      ? 'Practice by topic, race a 15-minute sprint or try adaptive practice. Your progress stays on this device.'
      : 'Practice by topic, race a 15-minute sprint or sit a full practice test. Your progress stays on this device.';
  const line = (i) => (intro ? { outer: 'intro-mask', inner: 'intro-line', style: { '--i': i } } : { outer: 'block', inner: 'block' });

  return (
    <div>
      {/* ---- hero: the headline, one action, and the desk */}
      <section aria-labelledby="home-title">
        <div className="grid items-end gap-x-12 gap-y-6 md:grid-cols-12">
          <h1 id="home-title" className="t-hero md:col-span-8">
            <span className={line(0).outer}>
              <span className={line(0).inner} style={line(0).style}>
                Get ready for
              </span>
            </span>{' '}
            <span className={line(1).outer}>
              <span className={line(1).inner} style={line(1).style}>
                the {label}.
              </span>
            </span>
          </h1>
          <div className={`md:col-span-4 md:pb-2 ${item(1).className}`} style={item(1).style}>
            <p className="max-w-[36ch] text-ink-muted">{lede}</p>
            <Button variant="primary" size="lg" className="mt-6 rounded-full" onClick={() => onPractice()}>
              Start practicing
              <ArrowRight aria-hidden="true" size={18} strokeWidth={2} />
            </Button>
          </div>
        </div>
        <div className="mt-10 md:mt-12">
          <HeroStage exam={exam} onNavigate={onNavigate} />
        </div>
      </section>

      {/* ---- today: the goal, the streak, every right answer */}
      <section
        ref={(el) => {
          todayRef.current = el;
          if (!intro) reveal(el);
        }}
        aria-labelledby="today-title"
        className={`mt-20 md:mt-24 ${item(2).className}`}
        style={item(2).style}
      >
        <h2 id="today-title" className="t-eyebrow">
          Today
        </h2>
        <dl className="mt-4 grid gap-x-12 gap-y-8 border-t border-line pt-6 sm:grid-cols-3">
          <div>
            <dt className="sr-only">Questions answered today</dt>
            <dd>
              <span className="block t-count">
                <CountUp value={answered} play={countPlay} />
                <span className="text-ink-muted"> / {goal}</span>
              </span>
              <span className="mt-1 block t-small text-ink-muted">questions today</span>
              <div
                role="progressbar"
                aria-label="Daily goal"
                aria-valuemin={0}
                aria-valuemax={goal}
                aria-valuenow={Math.min(answered, goal)}
                className="mt-4 h-[3px] max-w-[18rem] overflow-hidden rounded-full bg-line"
              >
                <div className="h-full origin-left rounded-full bg-accent" style={{ transform: `scaleX(${pct / 100})` }} />
              </div>
              <p className="mt-3 t-small text-ink-muted">
                {left > 0 ? `${left} more to reach your goal.` : 'Goal reached. The rest is extra.'}{' '}
                <button type="button" onClick={onOpenSettings} className="text-button u-link font-semibold text-ink">
                  Change goal
                </button>
              </p>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Streak</dt>
            <dd>
              <span className="block t-count">
                <CountUp value={streak} play={countPlay} />
              </span>
              <span className="mt-1 block t-small text-ink-muted">{streak === 1 ? 'day in a row' : 'days in a row'}</span>
              <p className="mt-4 t-small text-ink-muted">
                {streak === 0
                  ? 'Answer one question today to start a streak.'
                  : answered > 0
                    ? 'Done for today. Come back tomorrow to keep it.'
                    : 'Answer one question today to keep it.'}
              </p>
            </dd>
          </div>
          <div>
            <dt className="sr-only">Right answers</dt>
            <dd>
              <span className="block t-count">
                <CountUp value={right} play={countPlay} />
              </span>
              <span className="mt-1 block t-small text-ink-muted">{right === 1 ? 'right answer in all' : 'right answers in all'}</span>
              <p className="mt-4 t-small text-ink-muted">Counted across Practice, sprints and tests.</p>
            </dd>
          </div>
        </dl>
      </section>

      {/* ---- tracks */}
      <section aria-labelledby="tracks-title" ref={intro ? undefined : reveal} className={`mt-20 md:mt-24 ${item(3).className}`} style={item(3).style}>
        <h2 id="tracks-title" className="t-heading">
          Two tests, one place
        </h2>
        <ul className="mt-4 border-t border-line">
          {EXAM_IDS.map((id) => {
            const current = id === exam;
            return (
              <li key={id} className="border-b border-line">
                <button
                  type="button"
                  onClick={() => onPractice(id)}
                  data-cursor="view"
                  data-cursor-label="Start"
                  aria-describedby={`track-${id}`}
                  className={`press group grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-x-6 gap-y-1 text-left sm:grid-cols-[14rem_minmax(0,1fr)_auto] ${
                    isTablet ? 'py-7' : 'py-6'
                  }`}
                >
                  <span className="t-title">{EXAMS[id].label}</span>
                  <span id={`track-${id}`} className="col-span-2 row-start-2 t-small text-ink-muted sm:col-span-1 sm:row-start-auto">
                    {EXAMS[id].tagline}. {plural(bank[id].length, 'question')}.{current ? ' Your current track.' : ''}
                  </span>
                  <span className="row-start-1 inline-flex items-center gap-2 justify-self-end t-small font-semibold sm:row-start-auto">
                    {current && <span aria-hidden="true" className="h-2 w-2 rounded-full bg-accent" />}
                    Practice
                    <ArrowRight aria-hidden="true" size={18} strokeWidth={2} className="track-arrow" />
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* ---- recent */}
      <section aria-labelledby="recent-title" ref={intro ? undefined : reveal} className={`mt-20 md:mt-24 ${item(4).className}`} style={item(4).style}>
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
            className={`u-link t-small font-semibold text-ink ${isTablet ? 'min-h-11' : 'min-h-8'}`}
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
  );
}
