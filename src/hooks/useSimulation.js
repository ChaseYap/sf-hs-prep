import { useEffect, useMemo, useReducer, useRef } from 'react';
import { KEYS, readJson, writeJson, writeString } from '../lib/storage.js';
import { restoreSimulation } from '../lib/simulation.js';

// A full HSPT practice test: sections in order, each with its own clock. She moves freely inside
// the running section only. When its time runs out, or she finishes it, a break screen comes up
// before the next one. Answers and times are kept per question index across the whole test.
const initial = {
  status: 'IDLE', // 'IDLE' | 'RUNNING' | 'BREAK' | 'FINISHED'
  startedAt: 0,
  sections: [], // [{ id, start, end, seconds, want }]
  questions: [],
  sIdx: 0, // the running section, or on a break the next one
  idx: 0,
  answers: {},
  timeSpent: {},
  secondsLeft: 0,
  used: [], // seconds used per section
  meta: {},
};

/** Ends the running section: a break before the next one, or the results after the last. */
function endSection(s) {
  const sec = s.sections[s.sIdx];
  const used = s.used.map((u, i) => (i === s.sIdx ? sec.seconds - s.secondsLeft : u));
  if (s.sIdx >= s.sections.length - 1) return { ...s, used, status: 'FINISHED' };
  return { ...s, used, status: 'BREAK', sIdx: s.sIdx + 1, secondsLeft: 0 };
}

function reducer(s, a) {
  switch (a.type) {
    case 'start': {
      const first = a.plan.sections[0];
      return {
        ...initial,
        status: 'RUNNING',
        startedAt: a.startedAt,
        sections: a.plan.sections,
        questions: a.plan.questions,
        idx: first.start,
        secondsLeft: first.seconds,
        used: a.plan.sections.map(() => 0),
        meta: {},
      };
    }
    case 'restore':
      return a.state;
    case 'tick': {
      if (s.status !== 'RUNNING') return s;
      const timeSpent = { ...s.timeSpent, [s.idx]: (s.timeSpent[s.idx] || 0) + 1 };
      const left = s.secondsLeft - 1;
      return left <= 0 ? endSection({ ...s, timeSpent, secondsLeft: 0 }) : { ...s, timeSpent, secondsLeft: left };
    }
    case 'select': {
      if (s.status !== 'RUNNING') return s;
      const sec = s.sections[s.sIdx];
      const answers = { ...s.answers, [s.idx]: a.option };
      const idx = a.advance && s.idx < sec.end - 1 ? s.idx + 1 : s.idx;
      // A dev-HUD forced answer makes the whole test simulated: labeled, never saved, no marbles.
      const meta = a.fromHud && !s.meta.simulated ? { ...s.meta, simulated: true } : s.meta;
      return { ...s, answers, idx, meta };
    }
    case 'goto': {
      if (s.status !== 'RUNNING') return s;
      const sec = s.sections[s.sIdx];
      return { ...s, idx: Math.max(sec.start, Math.min(sec.end - 1, a.idx)) };
    }
    case 'finishSection':
      return s.status === 'RUNNING' ? endSection(s) : s;
    case 'startSection': {
      if (s.status !== 'BREAK') return s;
      const sec = s.sections[s.sIdx];
      return { ...s, status: 'RUNNING', idx: sec.start, secondsLeft: sec.seconds };
    }
    case 'endEarly': {
      // On a break: grade the sections taken so far and drop the rest.
      if (s.status !== 'BREAK' || s.sIdx === 0) return s;
      const keep = s.sections.slice(0, s.sIdx);
      const end = keep[keep.length - 1].end;
      return { ...s, status: 'FINISHED', sections: keep, questions: s.questions.slice(0, end), used: s.used.slice(0, s.sIdx), sIdx: keep.length - 1 };
    }
    case 'simulate':
      return { ...a.state, status: 'FINISHED', meta: { simulated: true } };
    case 'reset':
      return initial;
    default:
      return s;
  }
}

const SAVE_EVERY_MS = 5000;

function clearSaved() {
  writeString(KEYS.simQuestions, null);
  writeString(KEYS.simState, null);
}

/**
 * `active`: the section clock runs only while the Full test screen is showing (like the other
 * tests), so leaving the screen pauses it. A test in progress is saved in this browser: the
 * questions once when it starts, her place and answers as she goes (at once for an answer or a
 * new section, every 5 s for the clock, and when the tab is hidden). It comes back after a reload.
 */
export function useSimulation(active) {
  const [state, dispatch] = useReducer(reducer, initial, () => {
    const restored = restoreSimulation(readJson(KEYS.simQuestions), readJson(KEYS.simState));
    if (!restored) clearSaved();
    return restored || initial;
  });

  useEffect(() => {
    if (!active || state.status !== 'RUNNING') return undefined;
    const id = setInterval(() => dispatch({ type: 'tick' }), 1000);
    return () => clearInterval(id);
  }, [active, state.status]);

  // ---------------------------------------------------------------- saving
  const latest = useRef(state);
  const savedAt = useRef({ at: 0, key: '' });
  useEffect(() => {
    latest.current = state;
    if (state.status === 'IDLE' || state.status === 'FINISHED') {
      if (savedAt.current.key !== 'none') clearSaved();
      savedAt.current = { at: 0, key: 'none' };
      return;
    }
    // Saved at once when anything but the clock changed; the clock alone every few seconds.
    const key = `${state.startedAt}|${state.status}|${state.sIdx}|${state.idx}|${JSON.stringify(state.answers)}`;
    const now = Date.now();
    if (key === savedAt.current.key && now - savedAt.current.at < SAVE_EVERY_MS) return;
    if (!savedAt.current.key.startsWith(`${state.startedAt}|`)) {
      writeJson(KEYS.simQuestions, { startedAt: state.startedAt, sections: state.sections, questions: state.questions });
    }
    saveState(state);
    savedAt.current = { at: now, key };
  }, [state]);

  useEffect(() => {
    const flush = () => {
      const s = latest.current;
      if (s.status === 'RUNNING' || s.status === 'BREAK') saveState(s);
    };
    const onVisibility = () => document.visibilityState === 'hidden' && flush();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flush);
    };
  }, []);

  const actions = useMemo(
    () => ({
      start: (plan) => dispatch({ type: 'start', plan, startedAt: Date.now() }),
      select: (option, opts = {}) => dispatch({ type: 'select', option, ...opts }),
      goto: (idx) => dispatch({ type: 'goto', idx }),
      finishSection: () => dispatch({ type: 'finishSection' }),
      startSection: () => dispatch({ type: 'startSection' }),
      endEarly: () => dispatch({ type: 'endEarly' }),
      simulate: (s) => dispatch({ type: 'simulate', state: s }),
      reset: () => dispatch({ type: 'reset' }),
    }),
    [],
  );

  return { state, ...actions };
}

function saveState(s) {
  const { status, startedAt, sIdx, idx, answers, timeSpent, secondsLeft, used, meta } = s;
  writeJson(KEYS.simState, { status, startedAt, sIdx, idx, answers, timeSpent, secondsLeft, used, meta });
}
