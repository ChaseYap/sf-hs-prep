// The ONE place to edit the Gemini model list.
// Order matters: when a model is busy, slow to start, rate-limited or unavailable, the app tries
// the next one (lib/ai/gemini.js).
//
// Checked 2026-12-16 against Google's live model list (GET v1beta/models with a real key): all
// three IDs are listed and support generateContent.
//
// `thinking` is the thinkingConfig each model accepts with no thinking (so the whole token budget
// goes to the answer). Checked the same day with real requests:
//   gemini-3.8-flash       thinkingBudget 0 works; thinkingLevel "minimal" is refused
//   gemini-3.5-flash-lite  thinkingLevel "minimal" works; thinkingBudget 0 is refused (HTTP 400)
//   gemini-3.6-flash       not confirmed: under load that day it took 25 to 110 s to start
//                          with any setting (the same family as 3.8, so the same setting)
// If Google refuses a setting anyway, the app sends the request again without one.
//
// The lite model answers in about a second even when the larger ones are busy, so it is the
// first backup. Dropped earlier: gemini-3.5-flash (retired), gemini-3.1-flash-lite (shuts down
// 2027-05-07). A model ID saved in the browser that is no longer listed here falls back to the
// default.
export const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', shortLabel: 'Gemini 3.8 Flash', description: 'Newest, used first', thinking: { thinkingBudget: 0 } },
  { id: 'gemini-3.5-flash-lite', shortLabel: 'Gemini 3.5 Flash-Lite', description: 'Fastest, first backup', thinking: { thinkingLevel: 'minimal' } },
  { id: 'gemini-3.6-flash', shortLabel: 'Gemini 3.6 Flash', description: 'Second backup', thinking: { thinkingBudget: 0 } },
];

export const DEFAULT_GEMINI_MODEL = GEMINI_MODELS[0].id;
