// Prompt for "Regenerate with AI": a batch of fresh questions for every section of one track.
import { EXAM_DESCRIPTIONS, examplesBlock, outputRules, pickExamples, styleLines } from './style.js';

export function buildAIBatchPrompt(exam, sections, countPerSection, examplePool = []) {
  const total = sections.length * countPerSection;
  return `You write practice questions for an 8th grader in San Francisco preparing for ${EXAM_DESCRIPTIONS[exam]}

Write ${total} new multiple-choice questions: ${countPerSection} for each of these sections.
${styleLines(sections)}
Use a mix of "Standard", "Challenge" and "Advanced" difficulty.
${examplesBlock(pickExamples(examplePool, sections))}
${outputRules(total, sections)}`;
}
