import { useMemo } from 'react';
import { ArrowDown, ArrowUp, Equal, TriangleAlert } from 'lucide-react';
import { ADAPTIVE_START_LEVEL, ADAPTIVE_SUBJECTS } from '../config/exams.js';
import { useUi } from '../hooks/useSettings.js';
import { optionFromKey, shouldYieldToFocused, useModeInput } from '../lib/input.js';
import { TOP_LEVEL, levelName, levelOf, subjectById, subjectCounts } from '../lib/adaptive.js';
import { percent } from '../lib/format.js';
import { groupCountsFrom } from '../lib/jarGeometry.js';
import { Feedback, QuestionView } from '../components/QuestionView.jsx';
import { Panel, QuestionSwap, Steady } from '../components/TestChrome.jsx';
import { CornerJar } from '../components/MarbleJar.jsx';
import { Reveal } from '../components/anim.jsx';
import { Button, Notice, SectionTag } from '../components/ui.jsx';
import { useStartAtTop } from './FullTest.jsx';

const LEVELS = Array.from({ length: TOP_LEVEL }, (_, i) => i + 1);
/** Below this many questions a subject's sessions end early, and the set-up screen says so. */
const THIN = 30;

/** Adaptive Star practice: pick a subject, answer, and the level follows your answers. */
export function Adaptive({ adaptive, bank, marbles, onImport }) {
  useStartAtTop(adaptive.status);
  if (adaptive.status === 'RUNNING') return <AdaptiveRunning adaptive={adaptive} marbles={marbles} />;
  if (adaptive.status === 'DONE') return <AdaptiveSummary adaptive={adaptive} />;
  return <AdaptiveSetup adaptive={adaptive} pool={bank.STAR} onImport={onImport} />;
}

/** The level as three rising bars (filled up to her level) beside the words, which carry it alone too. */
function LevelMeter({ level, size = 'md' }) {
  const unit = size === 'lg' ? 8 : 6;
  return (
    <div className="flex items-center gap-3">
      <span aria-hidden="true" className="flex items-end gap-1">
        {LEVELS.map((n) => (
          <span key={n} className="relative w-2.5 overflow-hidden rounded-[3px] border border-field" style={{ height: 6 + n * unit }}>
            <span className={`absolute inset-0 bg-primary transition-opacity duration-200 ease-out ${n <= level ? 'opacity-100' : 'opacity-0'}`} />
          </span>
        ))}
      </span>
      <p className="leading-tight">
        <span className="block t-heading tnum">
          Level {level} of {TOP_LEVEL}
        </span>
        <span className="block t-small text-ink-muted">{levelName(level)}</span>
      </p>
    </div>
  );
}

/**
 * Her level over the session as a step line: one step per answer, the level she answered at,
 * then the level she's on now. Filled dots are right answers, hollow ones misses.
 */
function LevelPath({ history, level, max = 16, step = 14, row = 14, labels = false }) {
  const shown = history.slice(-max);
  if (!shown.length) return null;
  const left = labels ? 56 : 6;
  const y = (l) => 6 + (TOP_LEVEL - l) * row;
  const pts = [...shown.map((h) => h.target), level];
  const width = left + (pts.length - 1) * step + 8;
  const height = y(1) + 6;
  let d = `M${left} ${y(pts[0])}`;
  pts.slice(1).forEach((l, i) => {
    const x = left + (i + 1) * step;
    d += ` H${x} V${y(l)}`;
  });
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true" className="block shrink-0 overflow-visible">
      {LEVELS.map((l) => (
        <g key={l}>
          <line x1={labels ? left - 8 : 0} x2={width} y1={y(l)} y2={y(l)} stroke="var(--line)" strokeWidth="1" />
          {labels && (
            <text x="0" y={y(l)} dy="0.35em" fontSize="12" fill="var(--ink-muted)" className="tnum">
              Level {l}
            </text>
          )}
        </g>
      ))}
      <path d={d} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
      {shown.map((h, i) => (
        <circle
          key={i}
          cx={left + i * step}
          cy={y(h.target)}
          r={h.correct ? 5 : 4}
          fill={h.correct ? 'var(--primary)' : 'var(--surface)'}
          stroke={h.correct ? 'var(--surface)' : 'var(--primary)'}
          strokeWidth="2"
        />
      ))}
    </svg>
  );
}

function rightOf(history) {
  return history.filter((h) => h.correct).length;
}

/** "Right. Next question: Level 3, harder." and its icon, for the level move after an answer. */
function levelMove(last, level) {
  if (last.correct) {
    return level > last.target
      ? { Icon: ArrowUp, text: `Right, so the next question is harder: Level ${level}, ${levelName(level)}.` }
      : { Icon: Equal, text: `Right. You're at the top level, so the next one stays at Level ${level}.` };
  }
  return level < last.target
    ? { Icon: ArrowDown, text: `Missed, so the next question is easier: Level ${level}, ${levelName(level)}.` }
    : { Icon: Equal, text: `Missed. Level ${level} is the easiest, so the next one stays there.` };
}

function AdaptiveSetup({ adaptive, pool, onImport }) {
  const subjects = useMemo(
    () =>
      ADAPTIVE_SUBJECTS.map((s) => {
        const counts = subjectCounts(pool, s);
        return { ...s, counts, total: Object.values(counts).reduce((a, b) => a + b, 0) };
      }),
    [pool],
  );
  return (
    <div className="mx-auto max-w-[46rem] rounded-soft border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
      <h1 className="t-title">Adaptive Star practice</h1>
      <p className="mt-3 max-w-[60ch]">
        Star Reading and Star Math are adaptive: the questions get harder or easier as you go. Here, a right answer makes the next question harder and a miss makes it
        easier. There's no clock and no set length, so stop whenever you like.
      </p>
      <p className="mt-2 max-w-[60ch] t-small text-ink-muted">
        Levels 1 to {TOP_LEVEL} are this app's question levels ({LEVELS.map(levelName).join(', ')}), not Star scores. Each subject starts where you left off.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {subjects.map((s) => {
          const level = adaptive.levels[s.id] || ADAPTIVE_START_LEVEL;
          const resumed = Boolean(adaptive.levels[s.id]);
          return (
            <section key={s.id} aria-labelledby={`adaptive-${s.id}`} className="flex flex-col rounded-soft border border-line p-5">
              <h2 id={`adaptive-${s.id}`} className="t-heading">
                {s.label}
              </h2>
              <p className="mt-1 t-small text-ink-muted">{s.sections.map((x) => x.replace(/^Star (Reading|Math): /, '')).join(' and ')}</p>
              <div className="mt-4">
                <LevelMeter level={level} />
                <p className="mt-1.5 t-small text-ink-muted">{resumed ? 'Where you left off' : 'Everyone starts in the middle'}</p>
              </div>
              <p className="mt-4 t-small tnum">
                {s.total} questions: {LEVELS.map((l) => `${s.counts[l]} at Level ${l}`).join(', ')}
              </p>
              {s.total < THIN && (
                <p className="mt-2 flex items-start gap-1.5 t-small">
                  <TriangleAlert aria-hidden="true" size={16} strokeWidth={2.25} className="mt-px shrink-0 text-warning" />
                  <span>
                    Only {s.total} so far, so a session ends once you've seen them all.{' '}
                    <button type="button" onClick={onImport} className="text-button font-semibold text-primary underline-offset-4 hover:underline">
                      Add questions
                    </button>
                  </span>
                </p>
              )}
              <div className="mt-auto pt-5">
                <Button variant="primary" onClick={() => adaptive.start(s.id)} disabled={!s.total}>
                  Start {s.label}
                </Button>
              </div>
            </section>
          );
        })}
      </div>
    </div>
  );
}

function AdaptiveRunning({ adaptive, marbles }) {
  const { isTablet } = useUi();
  const { current, selected, history, level } = adaptive;
  const subject = subjectById(adaptive.subject);
  const answered = selected !== null;
  const last = history[history.length - 1];
  // The level shown is hers; a question can come from another level when hers has none left.
  const target = answered ? last.target : level;
  const served = levelOf(current);
  const move = answered ? levelMove(last, level) : null;
  const right = rightOf(history);

  useModeInput({
    onKey: (e) => {
      if (shouldYieldToFocused(e)) return;
      const opt = optionFromKey(e);
      if (opt !== null && !answered) {
        e.preventDefault();
        adaptive.answer(opt);
      } else if ((e.key === 'Enter' || e.key === ' ') && answered) {
        e.preventDefault();
        adaptive.next();
      }
    },
    onSwipeLeft: () => answered && adaptive.next(),
  });

  const width = current?.passage && isTablet ? 'max-w-5xl' : 'max-w-[46rem]';
  return (
    <>
      <Panel className={`mx-auto ${width}`}>
        <h1 className="sr-only">Adaptive {subject.label}</h1>
        <Steady className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-b border-line pb-4">
          <div role="status" aria-live="polite">
            <LevelMeter level={answered ? level : target} />
          </div>
          <div className="flex items-center gap-4">
            <LevelPath history={history} level={answered ? level : target} />
            <p className="t-small tnum text-ink-muted">
              {history.length ? `${right} of ${history.length} right` : subject.label}
            </p>
          </div>
        </Steady>

        <QuestionSwap id={current.id} className="pt-6">
          {served !== target && (
            <p className="mb-4 flex items-start gap-1.5 t-small">
              <TriangleAlert aria-hidden="true" size={16} strokeWidth={2.25} className="mt-px shrink-0 text-warning" />
              No Level {target} questions are left in {subject.label}, so this one is Level {served}.
            </p>
          )}
          <QuestionView
            q={current}
            selected={selected}
            reveal={answered}
            locked={answered}
            onSelect={adaptive.answer}
            metaRight={<span className="t-small tnum text-ink-muted">Question {history.length + (answered ? 0 : 1)}</span>}
          />

          {!answered && (
            <p className="mt-5 t-small text-ink-muted">
              {isTablet ? 'Tap an answer to check it.' : 'Press A to D (or 1 to 4) to answer, then Enter for the next question.'}
            </p>
          )}

          {answered && (
            <Reveal delay={selected === current.correctIndex ? 0.05 : 0.15} className="mt-6">
              <Feedback q={current} picked={selected} />
              <p className="mt-4 flex items-start gap-2 font-semibold">
                <move.Icon aria-hidden="true" size={18} strokeWidth={2.5} className="mt-0.5 shrink-0 text-primary" />
                {move.text}
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <Button onClick={adaptive.end}>End session</Button>
                <Button variant="primary" onClick={adaptive.next} className="ml-auto">
                  Next question
                </Button>
              </div>
            </Reveal>
          )}
        </QuestionSwap>
      </Panel>
      <CornerJar counts={groupCountsFrom(marbles)} label="Your jar">
        <p className="font-semibold tnum">{history.length ? `${right} of ${history.length} right` : 'Right answers add marbles'}</p>
        <p className="text-ink-muted">This session</p>
      </CornerJar>
    </>
  );
}

function AdaptiveSummary({ adaptive }) {
  const { isTablet } = useUi();
  const { history, level, startLevel, endReason } = adaptive;
  const subject = subjectById(adaptive.subject);
  const right = rightOf(history);
  const highest = history.length ? Math.max(...history.map((h) => h.target), level) : level;
  const byLevel = LEVELS.map((l) => {
    const at = history.filter((h) => h.target === l);
    return { level: l, n: at.length, right: rightOf(at) };
  }).filter((x) => x.n);

  return (
    <div className="mx-auto max-w-[46rem] space-y-4">
      {adaptive.simulated && <Notice tone="warning">Simulated: the dev HUD answered at least one question. Its answers aren't saved, and this session doesn't change your starting level.</Notice>}
      <div className="rounded-soft border border-line bg-surface px-5 py-8 sm:px-10 sm:py-10">
        <h1 className="t-title">{subject.label} session</h1>
        <p className="mt-1 t-small text-ink-muted">
          {endReason === 'out' ? `You've seen every ${subject.label} question in the bank. ` : ''}
          {history.length ? `Next time, ${subject.label} starts at Level ${level}.` : 'No questions answered.'}
        </p>

        {history.length > 0 && (
          <>
            <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
              {[
                ['Answered', history.length],
                ['Right', `${right} (${percent(right, history.length)}%)`],
                ['Level', `${startLevel} to ${level}`],
                ['Highest', `Level ${highest}`],
              ].map(([k, v]) => (
                <div key={k}>
                  <dt className="t-small text-ink-muted">{k}</dt>
                  <dd className="t-heading tnum">{v}</dd>
                </div>
              ))}
            </dl>

            <section aria-labelledby="adaptive-path" className="mt-8 border-t border-line pt-6">
              <h2 id="adaptive-path" className="t-heading">
                Your level, question by question
              </h2>
              <p className="mt-1 t-small text-ink-muted">Filled dots are right answers, open dots are misses. Higher is harder.</p>
              <div className="mt-4 overflow-x-auto pb-1">
                <LevelPath history={history} level={level} max={60} row={28} step={Math.max(12, Math.min(40, Math.floor(560 / history.length)))} labels />
              </div>
              <details className="mt-3">
                <summary className={`inline-flex cursor-pointer items-center font-semibold text-primary ${isTablet ? 'min-h-11' : 'min-h-10'}`}>Show as a table</summary>
                <table className="mt-2 w-full t-small">
                  <caption className="sr-only">Every question this session</caption>
                  <thead>
                    <tr className="border-b border-line text-left text-ink-muted">
                      <th scope="col" className="py-2 font-semibold">#</th>
                      <th scope="col" className="py-2 font-semibold">Topic</th>
                      <th scope="col" className="py-2 font-semibold">Level</th>
                      <th scope="col" className="py-2 text-right font-semibold">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h, i) => (
                      <tr key={i} className="border-b border-line last:border-0">
                        <td className="py-2 tnum text-ink-muted">{i + 1}</td>
                        <td className="py-2">
                          <SectionTag section={h.section} />
                        </td>
                        <td className="py-2 tnum">
                          {h.target}
                          {h.served !== h.target && <span className="text-ink-muted"> (asked at {h.served})</span>}
                        </td>
                        <td className="py-2 text-right font-semibold">{h.correct ? 'Right' : 'Missed'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </details>
            </section>

            <section aria-labelledby="adaptive-levels" className="mt-8 border-t border-line pt-6">
              <h2 id="adaptive-levels" className="t-heading">
                By level
              </h2>
              <ul className="mt-2">
                {byLevel.map((x) => (
                  <li key={x.level} className="flex items-center justify-between border-b border-line py-2.5 t-small last:border-0">
                    <span className="font-semibold">
                      Level {x.level}, {levelName(x.level)}
                    </span>
                    <span className="tnum">
                      {x.right} of {x.n} right
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          </>
        )}

        <div className="mt-8 flex flex-wrap gap-3">
          <Button variant="primary" onClick={() => adaptive.start(adaptive.subject)}>
            Another {subject.label} session
          </Button>
          <Button onClick={adaptive.reset}>Choose a subject</Button>
        </div>
      </div>
    </div>
  );
}
