// Shared wording for every prompt that asks Gemini to write questions.
// It describes the test formats honestly and asks for new questions in this app's JSON format;
// the reply is then checked by parseAiQuestions (./parse.js) and anything malformed is dropped.
import { pickRandom } from '../random.js';

export const EXAM_DESCRIPTIONS = {
  HSPT:
    'the HSPT (High School Placement Test by Scholastic Testing Service), which San Francisco Catholic high schools use for admission. ' +
    'Its five sections are Verbal Skills, Quantitative Skills, Reading, Mathematics and Language. Every question has four answer choices and no calculator is allowed.',
  STAR:
    'Lowell High School admission. SFUSD uses Renaissance Star Reading and Star Math, which are computer-adaptive, for its Winter Interim assessment. ' +
    'Write grade 8 practice questions that range from on-level to challenging. Do not claim any item count or time limit for the Star tests.',
};

export const SECTION_STYLE = {
  'Verbal Skills':
    'synonyms ("Which word most nearly means the same as X?"), antonyms, analogies ("A is to B as C is to"), word classification ("Which word does NOT belong with the others?") and short logic items built from ordering facts ("Which statement must be true?").',
  'Quantitative Skills':
    'number series ("Look at this series: ... What number should come next?"), comparisons of three expressions labeled (a), (b) and (c) whose options are statements such as "(a) is greater than (b)" (exactly one statement true), and number manipulation ("What number is 5 more than 20% of 60?").',
  Reading:
    'a 4 to 8 sentence nonfiction or literary passage in "passage", then a main-idea, detail, inference or vocabulary-in-context question about it.',
  Mathematics:
    'arithmetic, fractions, decimals, percents, ratios, basic algebra, geometry and measurement, all solvable without a calculator.',
  Language:
    'punctuation, capitalization, usage, spelling and composition. For error-identification items put three sentences as options 1 to 3 and "No mistakes" as option 4, and set "keepOrder": true.',
  'Star Reading: Vocab in Context':
    'one or two sentences in "passage" with the target word wrapped in **double asterisks**; the prompt asks what the bolded word means in context.',
  'Star Reading: Inference & Craft':
    'a 3 to 6 sentence literary or informational passage in "passage"; ask about inference, author\'s purpose, tone, word choice or text structure.',
  'Star Math: Algebra & Functions':
    'linear equations and inequalities, slope and intercepts, functions, systems of equations, exponent rules and properties of numbers.',
  'Star Math: Geometry & Data':
    'angles, triangles, similarity, the Pythagorean theorem, area, volume, mean, median and simple probability.',
};

export function styleLines(sections) {
  return sections.map((s) => `- ${s}: ${SECTION_STYLE[s] || 'grade 8 level questions for this topic.'}`).join('\n');
}

/** One example per section from the app's own practice or imported questions (hand-written ones first). */
export function pickExamples(pool, sections) {
  const out = [];
  for (const s of sections) {
    const inSection = pool.filter((q) => q.section === s && q.origin !== 'ai');
    const written = inSection.filter((q) => !q.template);
    const q = pickRandom(written.length ? written : inSection);
    if (q) out.push(q);
  }
  return out;
}

export function examplesBlock(examples) {
  if (!examples.length) return '';
  const json = examples.map((q) =>
    JSON.stringify({
      section: q.section,
      difficulty: q.difficulty,
      passage: q.passage,
      prompt: q.prompt,
      options: q.options,
      correctIndex: q.correctIndex,
      explanation: q.explanation,
      ...(q.keepOrder ? { keepOrder: true } : {}),
    }),
  );
  return `\nFORMAT EXAMPLES from this app's own practice set. Match the format and level; do not copy them:\n${json.join('\n')}\n`;
}

export function outputRules(count, sections) {
  return `OUTPUT FORMAT:
Return ONLY a JSON array of ${count} objects, with no markdown fences and no commentary. Each object has exactly these keys:
- "section": one of ${sections.map((s) => `"${s}"`).join(', ')}
- "difficulty": "Standard", "Challenge" or "Advanced"
- "passage": a string, or null when the question has no passage
- "prompt": the question
- "options": 4 different answer strings, without "A)" style letters
- "correctIndex": 0, 1, 2 or 3, the position of the single correct option
- "explanation": 1 to 3 sentences on why the answer is right and why the most tempting wrong answer is wrong
- "keepOrder": true only when the options must stay in order (for example "No mistakes" as the last option)

RULES:
- Write new questions. Do not copy questions from any published test, sample booklet or prep book.
- Exactly one option is correct. Work out every math problem before writing it, and make sure no wrong option is also correct.
- Never use placeholder text such as "Option A" or "TBD".`;
}
