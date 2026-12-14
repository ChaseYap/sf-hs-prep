// Prompt text ported from the legacy app's button handlers.
import { formatSeconds } from '../format.js';
import { SPRINT_COUNT } from '../../config/exams.js';
import { EXAM_DESCRIPTIONS, examplesBlock, outputRules, pickExamples, styleLines } from './style.js';

const letter = (i) => String.fromCharCode(65 + i);

/** "Ask AI Why" (infinite practice). */
export function askWhyPrompt(exam, q, pickedIndex) {
  const pickedText = q.options[pickedIndex];
  const correctText = q.options[q.correctIndex];
  const wasRight = pickedIndex === q.correctIndex;

  return `You are a supportive, sharp San Francisco high school entrance exam tutor helping an 8th grader prepare for the ${exam} (${q.section}).

${q.passage ? `Passage:\n"${q.passage}"\n\n` : ''}Question:
${q.prompt}

Options:
${q.options.map((o, i) => `${letter(i)}) ${o}`).join('\n')}

Student picked: ${pickedText} (${wasRight ? 'CORRECT' : 'INCORRECT'})
Correct answer: ${correctText}

Explain clearly in 3 short sections:
1. **Why "${correctText}" is right** (step-by-step logic)
2. **Trap Check** (${wasRight ? 'why the most tempting distractor is wrong' : `why "${pickedText}" is a classic trap`})
3. **30-Second Test Shortcut** (how to solve this pattern fast on test day)`;
}

function sectionSummary(report) {
  return report.sections
    .map((d) => `• ${d.section}: ${d.correct}/${d.total} (${Math.round((d.correct / d.total) * 100)}%), avg ${Math.round(d.seconds / d.total)}s/Q`)
    .join('\n');
}

function missedLines(report, withDifficulty) {
  return report.items
    .filter((it) => !it.isCorrect)
    .map(({ idx, q, picked, timeSec }) => {
      const tag = withDifficulty ? `${q.section} | ${q.difficulty} | ${timeSec}s` : `${q.section} | ${timeSec}s`;
      return `- Q${idx + 1} [${tag}]: "${q.prompt.replace(/\s+/g, ' ').slice(0, 140)}" -> Student picked: "${picked !== undefined ? q.options[picked] : 'Unanswered'}" | Correct: "${q.options[q.correctIndex]}"`;
    });
}

/** "Analyze Performance with AI" after a 30-question sprint. */
export function analyzeSprintPrompt(exam, report) {
  const missed = missedLines(report, false);
  return `You are an expert San Francisco high school entrance exam coach analyzing an 8th grader's 30-question timed ${exam} sprint.

Overall Score: ${report.correct} / ${SPRINT_COUNT} (${Math.round((report.correct / SPRINT_COUNT) * 100)}%)
Total Time Spent: ${formatSeconds(report.totalElapsed)} out of 15:00 (Average Pace: ${report.avgPace}s/question; target is 30s/question)

Section Breakdown:
${sectionSummary(report)}

Missed / Unanswered Questions (${missed.length}):
${missed.slice(0, 12).join('\n') || 'None — 30/30 perfect score!'}

Provide an encouraging, actionable diagnostic report with these four exact markdown headings:
### 1. What Went Well
### 2. What Needs Work
### 3. Pacing & Time-Management Diagnosis
### 4. Next 3 Study Drills`;
}

/**
 * "Analyze with AI" after a full HSPT practice test. `sectionTimes`: [{ id, used, limit, answered, total }]
 * in seconds. Only raw scores: the app can't compute the publisher's scaled scores or percentiles.
 */
export function analyzeFullTestPrompt(report, sectionTimes) {
  const missed = missedLines(report, true);
  const times = sectionTimes
    .map((s) => `- ${s.id}: ${s.answered}/${s.total} answered, ${formatSeconds(s.used)} used of ${formatSeconds(s.limit)}`)
    .join('\n');
  return `You are an expert San Francisco high school entrance exam coach analyzing an 8th grader's full-length HSPT practice test (five separately timed sections, no penalty for wrong answers). These are raw scores only; do not estimate scaled scores or percentiles.

Overall Score: ${report.correct} / ${report.total} (${report.accuracy}%)

Section Breakdown:
${sectionSummary(report)}

Time by Section:
${times}

Missed / Unanswered Questions (${missed.length}, first 20):
${missed.slice(0, 20).join('\n') || 'None, a perfect score!'}

Provide an encouraging, actionable diagnostic report with these four exact markdown headings:
### 1. What Went Well
### 2. What Needs Work
### 3. Pacing & Time-Management Diagnosis
### 4. Next 3 Study Drills`;
}

/** "Analyze Performance with AI" after a custom test. */
export function analyzeCustomPrompt(exam, cfg, report) {
  const missed = missedLines(report, true);
  const kind = cfg.source === 'AI' ? 'custom AI-generated' : 'custom';
  return `You are an expert San Francisco high school entrance exam coach analyzing an 8th grader's ${kind} ${exam} practice test.

Test Settings: ${report.total} questions | Difficulty: ${cfg.difficulty} | Timing: ${cfg.timed ? `${cfg.secondsPerQuestion}s/Q timed` : 'Untimed'}
Overall Score: ${report.correct} / ${report.total} (${report.accuracy}%)
Total Time Spent: ${formatSeconds(report.totalElapsed)} (Average Pace: ${report.avgPace}s/question)

Section Breakdown:
${sectionSummary(report)}

Missed / Unanswered Questions (${missed.length}):
${missed.length > 0 ? missed.join('\n') : 'None — 100% score!'}

Provide a detailed, encouraging coaching summary with these four markdown headings:
### 1. What Went Well
### 2. What Needs Work
### 3. Pattern & Pacing Diagnosis
### 4. Recommended Next Custom Test Settings`;
}

/**
 * Custom test written by Gemini. `examplePool` = this track's practice/imported questions,
 * from which one format example per chosen topic is shown to the model.
 */
export function customTestPrompt(exam, cfg, examplePool = []) {
  const count = Number(cfg.questionCount) || 15;
  const difficulty =
    cfg.difficulty === 'Mixed' ? 'a mix of "Standard", "Challenge" and "Advanced"' : `"${cfg.difficulty}" for every question`;
  const focus = cfg.focusNotes.trim();

  return `You write practice questions for an 8th grader in San Francisco preparing for ${EXAM_DESCRIPTIONS[exam]}

Write a custom practice test of ${count} new multiple-choice questions.
- Topics (spread the questions evenly across only these): ${cfg.topics.join(', ')}
- Difficulty: ${difficulty}
${focus ? `- The student asked to focus on: "${focus}"\n` : ''}
What each topic looks like:
${styleLines(cfg.topics)}
${examplesBlock(pickExamples(examplePool, cfg.topics))}
${outputRules(count, cfg.topics)}`;
}
