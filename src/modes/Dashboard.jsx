import { useMemo, useState } from 'react';
import { EXAMS, sectionColor } from '../config/exams.js';
import { useSmoothScroll } from '../hooks/useSmoothScroll.js';
import { useUi } from '../hooks/useSettings.js';
import { DAYS_SHOWN, HISTORY_POINTS, MIN_FOR_WEAK, WEEKS, buildDashboard, formatDuration, shortDate } from '../lib/dashboardStats.js';
import { Button, SectionTag, Segmented } from '../components/ui.jsx';
import { MinutesChart, ScoreChart, Sparkline } from '../components/charts.jsx';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Full tests exist on the HSPT track only.
const HISTORY_KINDS = [
  ['sprint', 'Sprints'],
  ['custom', 'Custom tests'],
  ['full', 'Full tests'],
  ['practice', 'Practice days'],
];
const historyKinds = (exam) => HISTORY_KINDS.filter(([k]) => k !== 'full' || exam === 'HSPT');
const HISTORY_EMPTY = {
  sprint: 'No sprints on this track yet. Each finished sprint adds a score here.',
  custom: 'No custom tests on this track yet. Each finished one adds a score here.',
  full: 'No full tests yet. Each finished one (or a single section) adds a score here.',
  practice: 'No practice on this track yet. Each day you practice adds a score here.',
};
const HISTORY_UNIT = { sprint: 'sprint', custom: 'custom test', full: 'full test', practice: 'practice day' };

/** Entrance: each block rises in turn (CSS .rise, transform and opacity, under 400 ms in all). */
// min-w-0: a block in the page's grid may shrink below its widest table (which then scrolls).
const rise = (i) => ({ className: 'rise min-w-0', style: { '--i': i } });

/** A table view of a chart, closed until she opens it. */
function TableView({ caption, head, rows }) {
  const { isTablet } = useUi();
  return (
    <details className="mt-3 t-small">
      <summary className={`inline-flex cursor-pointer items-center font-semibold text-primary underline-offset-4 hover:underline ${isTablet ? 'min-h-11' : 'min-h-8'}`}>
        Show as a table
      </summary>
      {/* A wide table scrolls in its own box on a narrow screen (Chrome lets the keyboard scroll it too). */}
      <div className="mt-2 max-w-xl overflow-x-auto">
      <table className="w-full text-left tnum">
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr className="border-b border-line text-ink-muted">
            {head.map((h) => (
              <th key={h} scope="col" className="py-1.5 pr-4 font-semibold">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r[0]} className="border-b border-line last:border-0">
              {r.slice(1).map((c, i) => (
                <td key={i} className="py-1.5 pr-4">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </details>
  );
}

function Summary({ totals }) {
  const items = [
    ['Questions answered', totals.answered.toLocaleString()],
    ['Right', totals.accuracy === null ? 'None yet' : `${totals.accuracy}%`],
    ['Average pace', totals.pace === null ? 'None yet' : `${totals.pace} s a question`],
    ['Study time, both tracks', totals.studySeconds ? formatDuration(totals.studySeconds) : 'None yet'],
  ];
  return (
    <dl className="mt-6 grid grid-cols-2 gap-x-8 gap-y-5 sm:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt className="t-small text-ink-muted">{k}</dt>
          <dd className="t-heading">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function Weakest({ weakest, onPractice }) {
  return (
    <section aria-labelledby="weak-title" {...rise(1)}>
      <h2 id="weak-title" className="t-heading">
        Work on next
      </h2>
      {weakest.length === 0 ? (
        <p className="mt-1 t-small text-ink-muted">
          Once a topic has {MIN_FOR_WEAK} answers, the ones you miss most show up here.
        </p>
      ) : (
        <ul className="mt-3 divide-y divide-line">
          {weakest.map((w, i) => (
            <li key={w.id} className="flex flex-wrap items-center gap-x-6 gap-y-3 py-3 first:pt-0 last:pb-0">
              {/* basis 16rem: on a phone the button wraps under the text instead of squeezing it */}
              <div className="min-w-0 flex-1 basis-64">
                <SectionTag section={w.id} />
                <p className="mt-0.5 t-small text-ink-muted tnum">
                  {w.accuracy}% right over {plural(w.answered, 'question')}
                  {w.pace !== null ? `, ${w.pace} s a question` : ''}
                </p>
              </div>
              <Button variant={i === 0 ? 'primary' : 'secondary'} onClick={() => onPractice(w.id)}>
                Practice this topic
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function ScoreHistory({ history, exam }) {
  const kinds = historyKinds(exam);
  const [chosen, setKind] = useState('sprint');
  const kind = kinds.some(([k]) => k === chosen) ? chosen : 'sprint';
  const points = history[kind];
  const unit = HISTORY_UNIT[kind];
  const read = (p) => ({ value: `${p.pct}% right`, detail: `${p.correct} of ${p.of}, ${shortDate(p.day)}` });
  return (
    <section aria-labelledby="history-title" {...rise(2)}>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 id="history-title" className="t-heading">
            Score history
          </h2>
          <p className="mt-0.5 t-small text-ink-muted">Each dot is one {unit}, oldest on the left, up to the latest {HISTORY_POINTS}.</p>
        </div>
        <Segmented label="Score history for" value={kind} options={kinds} onChange={setKind} />
      </div>
      <div className="mt-3 rounded-soft border border-line bg-surface px-3 pb-3 pt-2 sm:px-4">
        {points.length === 0 ? (
          <p className="px-1 py-10 text-center t-small text-ink-muted">{HISTORY_EMPTY[kind]}</p>
        ) : (
          <ScoreChart
            key={kind}
            points={points}
            read={read}
            label={`Score history, ${HISTORY_KINDS.find((k) => k[0] === kind)[1].toLowerCase()}`}
            xLabels={[shortDate(points[0].day), shortDate(points[points.length - 1].day)]}
          />
        )}
      </div>
      {points.length > 0 && (
        <TableView
          caption={`Scores, ${unit}s, oldest first`}
          head={['Date', 'Right', 'Score']}
          rows={points.map((p) => [p.id, shortDate(p.day), `${p.correct} of ${p.of}`, `${p.pct}%`])}
        />
      )}
    </section>
  );
}

function BySection({ sections, weekStarts }) {
  const [measure, setMeasure] = useState('accuracy');
  const isPace = measure === 'pace';
  /** Accuracy lines run 0 to 100%. Pace lines span each section's own range, so a few seconds show. */
  const scaleOf = (vals) => {
    if (!isPace) return { min: 0, max: 100 };
    const seen = vals.filter((v) => v !== null);
    if (!seen.length) return { min: 0, max: 60 };
    const lo = Math.min(...seen);
    const hi = Math.max(...seen);
    const pad = Math.max(3, (hi - lo) * 0.25);
    return { min: Math.max(0, lo - pad), max: hi + pad };
  };
  const fmt = (v) => (v === null ? '-' : isPace ? `${v} s` : `${v}%`);
  return (
    <section aria-labelledby="sections-title" {...rise(3)}>
      <h2 id="sections-title" className="t-heading">
        By section
      </h2>
      <p className="mt-0.5 t-small text-ink-muted">
        {isPace ? 'Seconds a question, practice and tests together. Lower is faster.' : 'Share of answers right.'} Lines show the last {WEEKS} weeks, this
        week on the right{isPace ? ', each on its own scale' : ''}.
      </p>
      <Segmented
        className="mt-3"
        label="Show by section"
        value={measure}
        options={[
          ['accuracy', 'Accuracy'],
          ['pace', 'Pace'],
        ]}
        onChange={setMeasure}
      />
      <ul className="mt-3 border-t border-line">
        {sections.map((s) => {
          const value = isPace ? s.pace : s.accuracy;
          const line = s.weeks.map((w) => (isPace ? w.pace : w.accuracy));
          return (
            <li key={s.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-1 border-b border-line py-3 sm:grid-cols-[minmax(0,1fr)_8rem_4.5rem]">
              <div className="min-w-0">
                <SectionTag section={s.id} />
                <p className="t-small text-ink-muted tnum">{s.answered ? `${plural(s.answered, 'answer')}` : 'No answers yet'}</p>
              </div>
              <div className="order-last col-span-2 sm:order-none sm:col-span-1">
                <Sparkline values={line} {...scaleOf(line)} color={sectionColor(s.id)} />
              </div>
              <span className="text-right t-heading tnum">{fmt(value)}</span>
            </li>
          );
        })}
      </ul>
      <TableView
        caption={`${isPace ? 'Seconds a question' : 'Percent right'} by section and week, oldest week first`}
        head={['Week of', ...sections.map((s) => s.id)]}
        rows={weekStarts.map((key, i) => [key, shortDate(key), ...sections.map((s) => fmt(isPace ? s.weeks[i].pace : s.weeks[i].accuracy))])}
      />
    </section>
  );
}

function StudyTime({ days, weekSeconds }) {
  const today = days[days.length - 1];
  const read = (d) => ({
    value: d.seconds ? formatDuration(d.seconds) : 'No study',
    detail: d.today ? 'Today' : new Date(`${d.key}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' }),
  });
  return (
    <section aria-labelledby="time-title" {...rise(4)}>
      <h2 id="time-title" className="t-heading">
        Study time
      </h2>
      <p className="mt-0.5 t-small text-ink-muted">
        {weekSeconds
          ? `Both tracks. Today ${today.seconds ? formatDuration(today.seconds) : 'none yet'}, the last 7 days ${formatDuration(weekSeconds)}.`
          : 'Both tracks. Time spent on questions shows up here, day by day.'}
      </p>
      <div className="mt-3 rounded-soft border border-line bg-surface px-3 pb-3 pt-2 sm:px-4">
        <MinutesChart days={days} read={read} label={`Minutes studied, last ${DAYS_SHOWN} days`} xLabels={[shortDate(days[0].key), 'Today']} />
      </div>
      <TableView
        caption={`Study time, last ${DAYS_SHOWN} days, oldest first`}
        head={['Day', 'Time']}
        rows={days.map((d) => [d.key, read(d).detail, d.seconds ? formatDuration(d.seconds) : '0'])}
      />
    </section>
  );
}

/**
 * Progress dashboard (original step 8) for the track chosen in the header: totals, the topics to
 * work on next, score history per mode, accuracy and pace per section over time, and study
 * time. Everything comes from saved progress; dev-HUD runs are never saved, so never shown.
 */
export function Dashboard({ progress, exam, onPracticeSection }) {
  useSmoothScroll();
  const data = useMemo(() => buildDashboard(progress, exam), [progress, exam]);
  const empty = data.totals.answered === 0 && !data.history.practice.length && !data.history.sprint.length && !data.history.custom.length;

  return (
    <div className="space-y-10">
      <header {...rise(0)}>
        <h1 className="t-title">{EXAMS[exam].label} progress</h1>
        <p className="mt-1 max-w-[60ch] t-small text-ink-muted">
          {empty
            ? 'Nothing here yet. Practice and tests on this track fill this page in.'
            : 'Saved in this browser. Practice and tests on this track count here.'}
        </p>
        <Summary totals={data.totals} />
      </header>

      <Weakest weakest={data.weakest} onPractice={onPracticeSection} />

      <ScoreHistory history={data.history} exam={exam} />

      <div className="grid gap-10 lg:grid-cols-2 lg:gap-12">
        <BySection sections={data.sections} weekStarts={data.weekStarts} />
        <StudyTime days={data.days} weekSeconds={data.weekSeconds} />
      </div>
    </div>
  );
}
