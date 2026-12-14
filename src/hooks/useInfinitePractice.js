import { useEffect, useMemo, useRef, useState } from 'react';
import { EXAMS } from '../config/exams.js';
import { ORIGIN_IDS } from '../lib/items.js';

const emptyStats = () => ({ answered: 0, correct: 0, streak: 0, bestStreak: 0 });

/**
 * Infinite untimed practice: per-track position and stats (in memory, like the legacy app).
 * `onAnswer(question, isCorrect, seconds)` fires for her own answers only, never for dev-HUD
 * forced ones. `seconds` runs from when the question appeared on the practice screen (`active`)
 * or the tab came back into view; 0 if that's unknown.
 */
export function useInfinitePractice(bank, exam, { onAnswer, active = true } = {}) {
  const [indexByExam, setIndexByExam] = useState({ HSPT: 0, STAR: 0 });
  // The chosen answer is tied to the question it was given for, so when the bank changes
  // (an import, new AI questions) a different card never shows up already answered.
  const [answered, setAnswered] = useState(null); // { id, option }
  const setSelected = (option, q = null) => setAnswered(option === null ? null : { id: q.id, option });
  const [statsByExam, setStatsByExam] = useState({ HSPT: emptyStats(), STAR: emptyStats() });
  const [sectionFilter, setSectionFilterState] = useState('ALL');
  const [originFilter, setOriginFilterState] = useState('ALL'); // 'ALL' | 'practice' | 'ai' | 'imported'

  const all = bank[exam] || [];
  // Topic pills in the track's own order, only for topics that have questions.
  const sections = useMemo(() => {
    const present = new Set(all.map((q) => q.section));
    return ['ALL', ...EXAMS[exam].sections.map((s) => s.id).filter((id) => present.has(id))];
  }, [all, exam]);

  const sectionCounts = useMemo(() => {
    const c = {};
    for (const q of all) c[q.section] = (c[q.section] || 0) + 1;
    return c;
  }, [all]);

  const inSection = useMemo(() => (sectionFilter === 'ALL' ? all : all.filter((q) => q.section === sectionFilter)), [all, sectionFilter]);
  const originCounts = useMemo(() => {
    const c = Object.fromEntries(ORIGIN_IDS.map((o) => [o, 0]));
    for (const q of inSection) c[q.origin] = (c[q.origin] || 0) + 1;
    return c;
  }, [inSection]);
  const pool = useMemo(() => (originFilter === 'ALL' ? inSection : inSection.filter((q) => q.origin === originFilter)), [inSection, originFilter]);

  const index = pool.length ? (indexByExam[exam] || 0) % pool.length : 0;
  const current = pool.length ? pool[index] : null;
  const selected = answered && current && answered.id === current.id ? answered.option : null;
  // Study-time clock for the dashboard: restarts whenever a new question is on screen.
  const clock = useRef({ id: null, at: 0 });
  const shownId = active && current && selected === null ? current.id : null;
  useEffect(() => {
    if (!shownId) {
      clock.current = { id: null, at: 0 };
      return undefined;
    }
    clock.current = { id: shownId, at: performance.now() };
    // Time in another tab doesn't count: restart when she comes back.
    const onVisible = () => {
      if (document.visibilityState === 'visible') clock.current = { id: shownId, at: performance.now() };
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [shownId]);

  const raw = statsByExam[exam];
  const stats = { ...raw, accuracy: raw.answered ? Math.round((raw.correct / raw.answered) * 100) : 0 };

  const record = (isCorrect) =>
    setStatsByExam((prev) => {
      const c = prev[exam];
      const streak = isCorrect ? c.streak + 1 : 0;
      return {
        ...prev,
        [exam]: {
          answered: c.answered + 1,
          correct: c.correct + (isCorrect ? 1 : 0),
          streak,
          bestStreak: Math.max(c.bestStreak, streak),
        },
      };
    });

  const answerCurrent = (option, { fromHud = false } = {}) => {
    if (!current || selected !== null) return;
    setSelected(option, current);
    const isCorrect = option === current.correctIndex;
    record(isCorrect);
    if (!fromHud) {
      const c = clock.current;
      const seconds = c.id === current.id ? (performance.now() - c.at) / 1000 : 0;
      onAnswer?.(current, isCorrect, seconds);
    }
  };
  const answer = (option) => answerCurrent(option);

  const next = () => {
    if (!pool.length) return;
    setIndexByExam((p) => ({ ...p, [exam]: ((p[exam] || 0) + 1) % pool.length }));
    setSelected(null);
  };

  /**
   * Dev HUD: answer the current card, or if already answered, advance and answer the next one.
   * `count`: save it like a real answer (progress, marbles); otherwise it only shows on screen.
   */
  const force = (makeCorrect, { count = false } = {}) => {
    if (!current) return;
    const pick = (q) => (makeCorrect ? q.correctIndex : (q.correctIndex + 1) % 4);
    if (selected === null) {
      answerCurrent(pick(current), { fromHud: !count });
      return;
    }
    const nextIdx = (index + 1) % pool.length;
    setIndexByExam((p) => ({ ...p, [exam]: nextIdx }));
    setSelected(pick(pool[nextIdx]), pool[nextIdx]);
    record(makeCorrect);
    if (count) onAnswer?.(pool[nextIdx], makeCorrect, 0);
  };

  const restart = () => {
    setIndexByExam((p) => ({ ...p, [exam]: 0 }));
    setSelected(null);
  };

  return {
    sections,
    sectionCounts,
    total: all.length,
    sectionTotal: inSection.length,
    originCounts,
    pool,
    current,
    cardNumber: index + 1,
    selected,
    stats,
    sectionFilter,
    originFilter,
    answer,
    next,
    force,
    setSectionFilter: (s) => {
      setSectionFilterState(s);
      setSelected(null);
    },
    setOriginFilter: (o) => {
      setOriginFilterState(o);
      restart();
    },
    onExamSwitch: () => {
      setSectionFilterState('ALL');
      setOriginFilterState('ALL');
      setSelected(null);
    },
    onBankReplaced: restart,
  };
}
