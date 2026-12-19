// Saved study progress (this browser only): answers per day, recent sessions, and
// correct answers per section (`marbles`, a name kept from the first version so saved progress still loads). Pure functions; useProgress wraps them.
// `jarLog`: the subjects of the latest right answers in order, one letter each (lib/jar/subjects.js),
// for the marble jar's colors.
// Simulated dev-HUD runs are never passed in here.
//
// A day: { answered, correct, seconds, sec: { [section]: { a, c, s } } }, where a = answered,
// c = right and s = seconds spent on those answered questions. `seconds` is all study time that
// day, blank test questions included. Days saved before step 8 have no seconds or sec; the
// dashboard counts them in totals only.
import { isSection } from '../config/exams.js';
import { appendJarLog, sanitizeJarLog } from './jar/subjects.js';

export const DEFAULT_GOAL = 30;
export const GOAL_OPTIONS = [10, 20, 30, 45, 60];
const MAX_SESSIONS = 200; // enough for months of score history
const MAX_DAYS = 400;
/** An untimed practice answer counts at most this long, so a question left open isn't hours of study. */
export const PRACTICE_SECONDS_CAP = 180;

/** Local calendar day, e.g. "2026-12-13". */
export function dayKey(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const emptyProgress = () => ({ version: 1, goal: DEFAULT_GOAL, days: {}, sessions: [], marbles: {}, jarLog: '' });

const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0);

/** Rebuilds a saved object field by field, so a damaged entry can't break the app. */
export function sanitizeProgress(raw) {
  const p = emptyProgress();
  if (!raw || typeof raw !== 'object') return p;
  if (GOAL_OPTIONS.includes(raw.goal)) p.goal = raw.goal;
  if (raw.days && typeof raw.days === 'object') {
    for (const [k, v] of Object.entries(raw.days)) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(k) && v && typeof v === 'object') {
        const answered = count(v.answered);
        const day = { answered, correct: Math.min(answered, count(v.correct)) };
        if (v.seconds !== undefined) day.seconds = count(v.seconds);
        if (v.sec && typeof v.sec === 'object') {
          day.sec = {};
          for (const [s, x] of Object.entries(v.sec)) {
            if (!isSection(s) || !x || typeof x !== 'object') continue;
            const a = count(x.a);
            day.sec[s] = { a, c: Math.min(a, count(x.c)), s: count(x.s) };
          }
        }
        p.days[k] = day;
      }
    }
  }
  if (Array.isArray(raw.sessions)) {
    p.sessions = raw.sessions
      .filter((s) => s && ['practice', 'sprint', 'custom', 'full'].includes(s.kind) && ['HSPT', 'STAR'].includes(s.exam))
      .slice(0, MAX_SESSIONS)
      .map((s) => ({
        id: String(s.id || '').slice(0, 40),
        kind: s.kind,
        exam: s.exam,
        day: typeof s.day === 'string' ? s.day.slice(0, 10) : '',
        at: count(s.at),
        answered: count(s.answered),
        correct: count(s.correct),
        total: count(s.total),
        ...(s.seconds !== undefined ? { seconds: count(s.seconds) } : {}),
      }));
  }
  if (raw.marbles && typeof raw.marbles === 'object') {
    for (const [k, v] of Object.entries(raw.marbles)) if (isSection(k)) p.marbles[k] = count(v);
  }
  p.jarLog = sanitizeJarLog(raw.jarLog);
  return p;
}

/** Adds to one day: answered, correct, seconds, and per-section { a, c, s }. */
function addToDay(days, day, { answered, correct, seconds, sec }) {
  const d = days[day] || { answered: 0, correct: 0 };
  const merged = { ...(d.sec || {}) };
  for (const [s, x] of Object.entries(sec)) {
    const o = merged[s] || { a: 0, c: 0, s: 0 };
    merged[s] = { a: o.a + x.a, c: o.c + x.c, s: o.s + x.s };
  }
  const next = {
    ...days,
    [day]: { answered: d.answered + answered, correct: d.correct + correct, seconds: (d.seconds || 0) + seconds, sec: merged },
  };
  const keys = Object.keys(next).sort();
  for (const k of keys.slice(0, Math.max(0, keys.length - MAX_DAYS))) delete next[k];
  return next;
}

const wholeSeconds = (n) => (Number.isFinite(n) && n > 0 ? Math.round(n) : 0);

function addMarbles(marbles, sectionCounts) {
  const next = { ...marbles };
  for (const [s, n] of Object.entries(sectionCounts)) if (n && isSection(s)) next[s] = (next[s] || 0) + n;
  return next;
}

/**
 * One answer in untimed practice. Today's practice for this track is one row in the recent list.
 * `seconds`: from the question appearing to the answer (capped by the caller).
 */
export function recordPracticeAnswer(p, { exam, section, correct, seconds = 0 }, now = new Date()) {
  const day = dayKey(now);
  const id = `practice-${exam}-${day}`;
  const prev = p.sessions.find((s) => s.id === id);
  const secs = wholeSeconds(Math.min(PRACTICE_SECONDS_CAP, seconds));
  const c = correct ? 1 : 0;
  const row = {
    id,
    kind: 'practice',
    exam,
    day,
    at: now.getTime(),
    answered: (prev?.answered || 0) + 1,
    correct: (prev?.correct || 0) + c,
    total: 0,
    seconds: (prev?.seconds || 0) + secs,
  };
  return {
    ...p,
    days: addToDay(p.days, day, { answered: 1, correct: c, seconds: secs, sec: { [section]: { a: 1, c, s: secs } } }),
    sessions: [row, ...p.sessions.filter((s) => s.id !== id)].slice(0, MAX_SESSIONS),
    marbles: correct ? addMarbles(p.marbles, { [section]: 1 }) : p.marbles,
    jarLog: correct ? appendJarLog(p.jarLog || '', [section]) : p.jarLog || '',
  };
}

/** Right answers per section in a test: the marbles it earns. */
export function testMarbles(questions, answers) {
  const bySection = {};
  questions.forEach((q, i) => {
    if (answers[i] !== undefined && answers[i] === q.correctIndex) bySection[q.section] = (bySection[q.section] || 0) + 1;
  });
  return bySection;
}

/** The id a finished test is saved under (recordTest), e.g. "sprint-1765550000000". */
export const testId = (kind, startedAt) => `${kind}-${startedAt}`;

/**
 * A finished sprint or custom test. `startedAt` makes recording it twice a no-op.
 * `timeSpent`: seconds per question index, as the test clock counted them.
 */
export function recordTest(p, { kind, exam, questions, answers, timeSpent = {}, startedAt }, now = new Date()) {
  const id = testId(kind, startedAt);
  if (p.sessions.some((s) => s.id === id)) return p;
  let answered = 0;
  let correct = 0;
  let seconds = 0;
  const bySection = {};
  const rightSections = [];
  const sec = {};
  questions.forEach((q, i) => {
    const t = wholeSeconds(timeSpent[i]);
    seconds += t;
    if (answers[i] === undefined) return;
    answered++;
    const right = answers[i] === q.correctIndex;
    const o = (sec[q.section] ||= { a: 0, c: 0, s: 0 });
    o.a++;
    o.s += t;
    if (right) {
      correct++;
      o.c++;
      bySection[q.section] = (bySection[q.section] || 0) + 1;
      rightSections.push(q.section);
    }
  });
  const day = dayKey(now);
  const row = { id, kind, exam, day, at: now.getTime(), answered, correct, total: questions.length, seconds };
  return {
    ...p,
    days: addToDay(p.days, day, { answered, correct, seconds, sec }),
    sessions: [row, ...p.sessions].slice(0, MAX_SESSIONS),
    marbles: addMarbles(p.marbles, bySection),
    jarLog: appendJarLog(p.jarLog || '', rightSections),
  };
}

/** Days in a row with at least one answer, counting back from today (or yesterday, until today has one). */
export function dayStreak(days, now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const has = (date) => (days[dayKey(date)]?.answered || 0) > 0;
  if (!has(d)) d.setDate(d.getDate() - 1);
  let n = 0;
  while (has(d)) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

export const totalMarbles = (marbles) => Object.values(marbles).reduce((a, b) => a + b, 0);
