// Tracks, sections and fixed test settings.

// HSPT section names, question counts and times follow the published HSPT format (brief section 11).
// `fullTest` = questions in that section of a full HSPT; Star is adaptive, so it has none.
// `minutes` = that section's time limit. Language's could not be confirmed, so it is a setting
// (SIM_LANGUAGE_MINUTES_DEFAULT, changed on the Full test screen).
// `needsPassage` = questions in this section refer to a passage or context sentence.
export const EXAMS = {
  HSPT: {
    id: 'HSPT',
    label: 'HSPT',
    tagline: 'Catholic high school placement',
    sections: [
      { id: 'Verbal Skills', fullTest: 60, minutes: 16 },
      { id: 'Quantitative Skills', fullTest: 52, minutes: 30 },
      { id: 'Reading', fullTest: 62, minutes: 25, needsPassage: true },
      { id: 'Mathematics', fullTest: 64, minutes: 45 },
      { id: 'Language', fullTest: 60, minutes: null },
    ],
  },
  STAR: {
    id: 'STAR',
    label: 'Lowell Star',
    tagline: 'SFUSD Star Reading & Math',
    sections: [
      { id: 'Star Reading: Vocab in Context', needsPassage: true },
      { id: 'Star Math: Algebra & Functions' },
      { id: 'Star Reading: Inference & Craft', needsPassage: true },
      { id: 'Star Math: Geometry & Data' },
    ],
  },
};

/** Older names accepted on import (lower-case keys). */
export const SECTION_ALIASES = {
  'reading comprehension': 'Reading',
  'language mechanics': 'Language',
  'language skills': 'Language',
  verbal: 'Verbal Skills',
  quantitative: 'Quantitative Skills',
  'quantitative skills': 'Quantitative Skills',
  math: 'Mathematics',
  'star reading: vocabulary in context': 'Star Reading: Vocab in Context',
};

export const EXAM_IDS = ['HSPT', 'STAR'];

const SECTION_IDS = new Set(Object.values(EXAMS).flatMap((e) => e.sections.map((s) => s.id)));
/** A section of either track (saved progress keeps right answers per section). */
export const isSection = (sectionId) => SECTION_IDS.has(sectionId);

export const SPRINT_COUNT = 30;
export const SPRINT_TOTAL_SECONDS = 30 * 30; // 15:00, 30 s per question
export const SPRINT_LOW_TIME = 90; // clock turns red at 1:30
export const SLOW_QUESTION_SECONDS = 35; // per-question timer turns amber
export const CUSTOM_LOW_TIME = 60;

// Full HSPT simulation. The Language time limit is unconfirmed (brief section 11): 25 minutes makes
// the five sections add up to the published "about 2.5 hours" (16 + 30 + 25 + 45 + 25 = 141 min).
export const SIM_LANGUAGE_MINUTES_DEFAULT = 25;
export const SIM_LANGUAGE_MINUTES_RANGE = [10, 60];
export const SIM_LOW_TIME = 60; // the section clock turns red, and the "fill every blank" reminder shows
export const simSectionMinutes = (section, languageMinutes) => section.minutes ?? languageMinutes;

export const DIFFICULTIES = ['Standard', 'Challenge', 'Advanced'];

// Adaptive Star practice. Star itself is adaptive with no published item counts or time limits
// (brief section 11), so this is open-ended and untimed. Levels are the bank's difficulty tags.
export const ADAPTIVE_LEVELS = DIFFICULTIES; // level 1, 2, 3
export const ADAPTIVE_START_LEVEL = 2;
export const ADAPTIVE_SUBJECTS = [
  { id: 'reading', label: 'Star Reading', sections: ['Star Reading: Vocab in Context', 'Star Reading: Inference & Craft'] },
  { id: 'math', label: 'Star Math', sections: ['Star Math: Algebra & Functions', 'Star Math: Geometry & Data'] },
];

export const CUSTOM_COUNTS = [
  { value: 5, label: '5, a quick warm-up' },
  { value: 10, label: '10, a short drill' },
  { value: 15, label: '15, a standard set' },
  { value: 20, label: '20, deep practice' },
  { value: 25, label: '25, an extended set' },
  { value: 30, label: '30, a full set' },
];

export const CUSTOM_PACES = [
  { value: 20, label: 'Fast, 20 s each' },
  { value: 30, label: 'HSPT pace, 30 s each' },
  { value: 45, label: 'Star pace, 45 s each' },
  { value: 60, label: 'Relaxed, 60 s each' },
];

export function defaultCustomConfig(examId) {
  return {
    source: 'BANK', // 'BANK' (question bank, no key needed) | 'AI' (Gemini writes the questions)
    origin: 'ALL', // bank only: 'ALL' | 'practice' | 'imported' | 'ai'
    topics: EXAMS[examId].sections.map((s) => s.id),
    questionCount: 15,
    difficulty: 'Mixed',
    timed: true,
    // Legacy defaulted Star to 35 s, which was not one of the pace options; 45 s is the Star pace option.
    secondsPerQuestion: examId === 'HSPT' ? 30 : 45,
    feedbackMode: 'END', // 'END' | 'INSTANT'
    focusNotes: '',
  };
}
