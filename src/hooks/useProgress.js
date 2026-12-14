import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { KEYS, readJson, writeJson } from '../lib/storage.js';
import { GOAL_OPTIONS, dayKey, dayStreak, recordPracticeAnswer, recordTest, sanitizeProgress, totalMarbles } from '../lib/progress.js';

/** Saved progress: daily goal, day streak, recent sessions, marbles per section. */
export function useProgress() {
  const [progress, setProgress] = useState(() => sanitizeProgress(readJson(KEYS.progress)));
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    writeJson(KEYS.progress, progress);
  }, [progress]);

  const today = dayKey();
  const derived = useMemo(
    () => ({
      today: progress.days[today] || { answered: 0, correct: 0 },
      streakDays: dayStreak(progress.days),
      marbleTotal: totalMarbles(progress.marbles),
    }),
    [progress, today],
  );

  return {
    ...progress,
    ...derived,
    recordPracticeAnswer: useCallback((a) => setProgress((p) => recordPracticeAnswer(p, a)), []),
    recordTest: useCallback((t) => setProgress((p) => recordTest(p, t)), []),
    setGoal: useCallback((goal) => GOAL_OPTIONS.includes(goal) && setProgress((p) => ({ ...p, goal })), []),
  };
}
