import { useEffect, useRef, useState } from 'react';
import { ADAPTIVE_START_LEVEL } from '../config/exams.js';
import { clampLevel, levelOf, nextLevel, pickAdaptive, subjectById } from '../lib/adaptive.js';
import { contentKey } from '../lib/items.js';
import { KEYS, readJson, writeJson } from '../lib/storage.js';

const idle = { status: 'IDLE', subject: null, startLevel: 0, level: 0, current: null, selected: null, history: [], used: [], simulated: false, endReason: '' };

/** Where each subject's next session starts: the level she finished on last time. */
function savedLevels() {
  const raw = readJson(KEYS.adaptiveLevel);
  const out = {};
  if (raw && typeof raw === 'object') for (const [k, v] of Object.entries(raw)) if (subjectById(k) && Number.isInteger(v)) out[k] = clampLevel(v);
  return out;
}

/** The next question at her level, or the end of the session if the subject has none left. */
function advance(s, pool) {
  const last = s.history[s.history.length - 1];
  const q = pickAdaptive(pool, {
    subject: subjectById(s.subject),
    level: s.level,
    used: new Set(s.used),
    lastSection: last?.section ?? null,
    lean: last ? (last.correct ? 1 : -1) : 0,
  });
  if (!q) return { ...s, status: 'DONE', current: null, selected: null, endReason: 'out' };
  return { ...s, current: q, selected: null, used: [...s.used, contentKey(q)] };
}

function answered(s, option, fromHud) {
  const q = s.current;
  const correct = option === q.correctIndex;
  return {
    ...s,
    selected: option,
    level: nextLevel(s.level, correct),
    history: [...s.history, { id: q.id, section: q.section, served: levelOf(q), target: s.level, correct }],
    simulated: s.simulated || fromHud,
  };
}

/**
 * Adaptive Star practice (Lowell Star track). Untimed and open-ended: she answers, sees whether she
 * was right and why, and the next question is a level harder or easier. Her own answers count as
 * practice (`onAnswer(question, isCorrect, seconds)`: progress, marbles, the dashboard); dev-HUD
 * answers move the level but are never saved, and a session with one doesn't save its level.
 */
export function useAdaptive(pool, { onAnswer, active = true } = {}) {
  const [s, setS] = useState(idle);
  const [levels, setLevels] = useState(savedLevels);

  // Study-time clock, as in practice: from the question appearing (or the tab coming back) to the answer.
  const clock = useRef({ id: null, at: 0 });
  const shownId = active && s.status === 'RUNNING' && s.current && s.selected === null ? s.current.id : null;
  useEffect(() => {
    if (!shownId) {
      clock.current = { id: null, at: 0 };
      return undefined;
    }
    clock.current = { id: shownId, at: performance.now() };
    const onVisible = () => {
      if (document.visibilityState === 'visible') clock.current = { id: shownId, at: performance.now() };
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [shownId]);

  const start = (subjectId) => {
    const level = levels[subjectId] || ADAPTIVE_START_LEVEL;
    setS(advance({ ...idle, status: 'RUNNING', subject: subjectId, startLevel: level, level }, pool));
  };

  const answer = (option) => {
    if (s.status !== 'RUNNING' || !s.current || s.selected !== null) return;
    const next = answered(s, option, false);
    setS(next);
    const c = clock.current;
    const seconds = c.id === s.current.id ? (performance.now() - c.at) / 1000 : 0;
    onAnswer?.(s.current, option === s.current.correctIndex, seconds);
    if (!next.simulated) {
      const saved = { ...levels, [s.subject]: next.level };
      setLevels(saved);
      writeJson(KEYS.adaptiveLevel, saved);
    }
  };

  const next = () => setS((p) => (p.status === 'RUNNING' && p.selected !== null ? advance(p, pool) : p));

  /**
   * Dev HUD: answer this question, or if it's answered, the next one.
   * `count`: save it like her own answer (progress, marbles, level); otherwise the session is simulated.
   */
  const force = (makeCorrect, { count = false } = {}) => {
    if (s.status !== 'RUNNING') return;
    const t = s.selected !== null ? advance(s, pool) : s;
    if (t.status !== 'RUNNING' || !t.current) {
      setS(t);
      return;
    }
    const q = t.current;
    const next = answered(t, makeCorrect ? q.correctIndex : (q.correctIndex + 1) % 4, !count);
    setS(next);
    if (!count) return;
    onAnswer?.(q, makeCorrect, 0);
    if (!next.simulated) {
      const saved = { ...levels, [t.subject]: next.level };
      setLevels(saved);
      writeJson(KEYS.adaptiveLevel, saved);
    }
  };

  return {
    ...s,
    levels,
    start,
    answer,
    next,
    force,
    end: () => setS((p) => (p.status === 'RUNNING' ? { ...p, status: 'DONE', endReason: 'stopped' } : p)),
    reset: () => setS(idle),
  };
}
