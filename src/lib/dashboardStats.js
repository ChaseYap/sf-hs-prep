// The progress dashboard's numbers, worked out from saved progress (lib/progress.js).
// Pure functions; only the dashboard's lazy chunk imports this file.
// Simulated dev-HUD runs are never saved, so they can't show up here.
import { EXAMS } from '../config/exams.js';
import { dayKey } from './progress.js';

export const WEEKS = 8; // section trend lines cover the last 8 weeks
export const DAYS_SHOWN = 14; // the study-time chart covers the last 14 days
export const HISTORY_POINTS = 20; // the score chart shows the latest 20 scores
/** A section needs this many answers before it can be called a weakest topic. */
export const MIN_FOR_WEAK = 10;

const DAY_MS = 86400000;
const startOfDay = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
/** Whole days from `key` (YYYY-MM-DD) to today; DST days round to the right count. */
const ageInDays = (key, today) => Math.round((today - new Date(`${key}T00:00:00`)) / DAY_MS);

const ratio = (a, b) => (b > 0 ? a / b : null);

/** "Dec 13" for a YYYY-MM-DD key. */
export function shortDate(key) {
  return new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

/** "45 s", "12 min", "2 h 5 min". */
export function formatDuration(totalSec) {
  const s = Math.max(0, Math.round(totalSec));
  if (s < 60) return `${s} s`;
  const min = Math.round(s / 60);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return min % 60 ? `${h} h ${min % 60} min` : `${h} h`;
}

/** Score history for one kind of session on one track, oldest first. */
function scoreHistory(sessions, exam, kind) {
  return sessions
    .filter((s) => s.exam === exam && s.kind === kind && (kind === 'practice' ? s.answered : s.total) > 0)
    .sort((a, b) => a.at - b.at)
    .slice(-HISTORY_POINTS)
    .map((s) => {
      const of = kind === 'practice' ? s.answered : s.total;
      return { id: s.id, day: s.day, correct: s.correct, of, pct: Math.round((s.correct / of) * 100) };
    });
}

/**
 * Everything the dashboard shows for one track:
 * - totals: answered, correct, seconds and pace across the track's sections
 * - sections: per section, all-time totals plus WEEKS weekly buckets (oldest first)
 * - weakest: up to 2 sections with MIN_FOR_WEAK+ answers, lowest accuracy first
 * - history: score lists for sprints, custom tests and practice days
 * - days: study seconds for each of the last DAYS_SHOWN days (both tracks), oldest first
 */
export function buildDashboard(progress, exam, now = new Date()) {
  const today = startOfDay(now);
  const ids = EXAMS[exam].sections.map((s) => s.id);
  const sections = Object.fromEntries(
    ids.map((id) => [id, { id, a: 0, c: 0, s: 0, weeks: Array.from({ length: WEEKS }, () => ({ a: 0, c: 0, s: 0 })) }]),
  );

  let studySeconds = 0;
  for (const [key, d] of Object.entries(progress.days)) {
    studySeconds += d.seconds || 0;
    if (!d.sec) continue;
    const age = ageInDays(key, today);
    const w = age >= 0 ? Math.floor(age / 7) : -1;
    for (const [id, x] of Object.entries(d.sec)) {
      const sec = sections[id];
      if (!sec) continue; // the other track's section
      sec.a += x.a;
      sec.c += x.c;
      sec.s += x.s;
      if (w >= 0 && w < WEEKS) {
        const wk = sec.weeks[WEEKS - 1 - w];
        wk.a += x.a;
        wk.c += x.c;
        wk.s += x.s;
      }
    }
  }

  const list = ids.map((id) => {
    const x = sections[id];
    return {
      id,
      answered: x.a,
      correct: x.c,
      accuracy: x.a ? Math.round((x.c / x.a) * 100) : null,
      pace: x.a && x.s ? Math.round(x.s / x.a) : null,
      weeks: x.weeks.map((wk) => ({
        answered: wk.a,
        accuracy: wk.a ? Math.round((wk.c / wk.a) * 100) : null,
        pace: wk.a && wk.s ? Math.round(wk.s / wk.a) : null,
      })),
    };
  });

  const totals = list.reduce((t, x) => ({ answered: t.answered + x.answered, correct: t.correct + x.correct }), { answered: 0, correct: 0 });
  const timed = Object.values(sections).reduce((t, x) => (x.s ? { a: t.a + x.a, s: t.s + x.s } : t), { a: 0, s: 0 });

  const weakest = list
    .filter((x) => x.answered >= MIN_FOR_WEAK)
    .sort((a, b) => ratio(a.correct, a.answered) - ratio(b.correct, b.answered))
    .slice(0, 2);

  const days = Array.from({ length: DAYS_SHOWN }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (DAYS_SHOWN - 1 - i));
    const key = dayKey(d);
    return { key, seconds: progress.days[key]?.seconds || 0, today: i === DAYS_SHOWN - 1 };
  });
  const weekSeconds = days.slice(-7).reduce((a, d) => a + d.seconds, 0);

  // Weeks are the 7 days ending today, the 7 before that, and so on; each is labeled by its first day.
  const weekStarts = Array.from({ length: WEEKS }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (WEEKS - 1 - i) * 7 - 6);
    return dayKey(d);
  });

  return {
    totals: {
      ...totals,
      accuracy: totals.answered ? Math.round((totals.correct / totals.answered) * 100) : null,
      pace: timed.a ? Math.round(timed.s / timed.a) : null,
      studySeconds,
    },
    sections: list,
    weakest,
    weekStarts,
    history: {
      sprint: scoreHistory(progress.sessions, exam, 'sprint'),
      custom: scoreHistory(progress.sessions, exam, 'custom'),
      full: scoreHistory(progress.sessions, exam, 'full'),
      practice: scoreHistory(progress.sessions, exam, 'practice'),
    },
    days,
    weekSeconds,
  };
}
