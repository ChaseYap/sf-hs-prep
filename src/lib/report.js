import { percent } from './format.js';

/**
 * Scorecard for a finished sprint or custom test (same numbers the legacy results screens showed).
 * Sections are sorted weakest first.
 */
export function buildReport(session) {
  const { questions, answers, timeSpent, timed, totalSeconds, secondsLeft } = session;
  let correct = 0;
  const sectionMap = {};

  const items = questions.map((q, idx) => {
    const picked = answers[idx];
    const isCorrect = picked === q.correctIndex;
    const timeSec = timeSpent[idx] || 0;
    if (isCorrect) correct++;
    const s = (sectionMap[q.section] ||= { section: q.section, total: 0, correct: 0, seconds: 0 });
    s.total++;
    if (isCorrect) s.correct++;
    s.seconds += timeSec;
    return { idx, q, picked, isCorrect, timeSec };
  });

  const spent = Object.values(timeSpent).reduce((a, b) => a + b, 0);
  const totalElapsed = Math.max(1, timed ? totalSeconds - secondsLeft : spent);
  const total = questions.length;

  return {
    correct,
    total,
    accuracy: percent(correct, total),
    totalElapsed,
    avgPace: total ? Math.round(totalElapsed / total) : 0,
    sections: Object.values(sectionMap).sort((a, b) => a.correct / a.total - b.correct / b.total),
    items,
  };
}
