import { useEffect, useMemo, useReducer } from 'react';

// One engine for both the 30-question sprint and custom tests:
// questions, current index, answers, per-question seconds, optional countdown.
const initial = {
  status: 'IDLE', // 'IDLE' | 'RUNNING' | 'FINISHED'
  questions: [],
  idx: 0,
  answers: {}, // { [questionIndex]: optionIndex }
  timeSpent: {}, // { [questionIndex]: seconds }
  timed: false,
  totalSeconds: 0,
  secondsLeft: 0,
  startedAt: 0,
  meta: {},
};

function reducer(s, a) {
  switch (a.type) {
    case 'start':
      return {
        ...initial,
        status: 'RUNNING',
        questions: a.questions,
        timed: a.totalSeconds > 0,
        totalSeconds: a.totalSeconds,
        secondsLeft: a.totalSeconds,
        startedAt: Date.now(),
        meta: a.meta || {},
      };
    case 'tick': {
      if (s.status !== 'RUNNING') return s;
      const timeSpent = { ...s.timeSpent, [s.idx]: (s.timeSpent[s.idx] || 0) + 1 };
      if (!s.timed) return { ...s, timeSpent };
      const left = s.secondsLeft - 1;
      return left <= 0
        ? { ...s, timeSpent, secondsLeft: 0, status: 'FINISHED' }
        : { ...s, timeSpent, secondsLeft: left };
    }
    case 'select': {
      if (s.status !== 'RUNNING') return s;
      if (a.lock && s.answers[s.idx] !== undefined) return s;
      const answers = { ...s.answers, [s.idx]: a.option };
      const idx = a.advance && s.idx < s.questions.length - 1 ? s.idx + 1 : s.idx;
      // A dev-HUD forced answer makes the whole run simulated: labeled, never saved, no marbles.
      const meta = a.fromHud && !s.meta.simulated ? { ...s.meta, simulated: true } : s.meta;
      return { ...s, answers, idx, meta };
    }
    case 'goto':
      if (s.status !== 'RUNNING') return s;
      return { ...s, idx: Math.max(0, Math.min(s.questions.length - 1, a.idx)) };
    case 'finish':
      return s.status === 'RUNNING' ? { ...s, status: 'FINISHED' } : s;
    case 'simulate':
      return {
        ...initial,
        status: 'FINISHED',
        questions: a.questions,
        answers: a.answers,
        timeSpent: a.timeSpent,
        timed: true,
        totalSeconds: a.totalSeconds,
        secondsLeft: a.secondsLeft,
        startedAt: Date.now(),
        meta: { ...a.meta, simulated: true },
      };
    case 'reset':
      return initial;
    default:
      return s;
  }
}

/** `active`: the clock only runs while this mode is on screen (legacy behavior). */
export function useTestSession(active) {
  const [state, dispatch] = useReducer(reducer, initial);

  useEffect(() => {
    if (!active || state.status !== 'RUNNING') return undefined;
    const id = setInterval(() => dispatch({ type: 'tick' }), 1000);
    return () => clearInterval(id);
  }, [active, state.status]);

  const actions = useMemo(
    () => ({
      start: (questions, totalSeconds, meta) => dispatch({ type: 'start', questions, totalSeconds, meta }),
      select: (option, opts = {}) => dispatch({ type: 'select', option, ...opts }),
      goto: (idx) => dispatch({ type: 'goto', idx }),
      finish: () => dispatch({ type: 'finish' }),
      simulate: (payload) => dispatch({ type: 'simulate', ...payload }),
      reset: () => dispatch({ type: 'reset' }),
    }),
    [],
  );

  return { state, ...actions };
}
