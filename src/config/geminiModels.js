// The ONE place to edit the Gemini model list.
// Order matters: when a model returns 404/503 or times out, the app tries the next one.
//
// Checked 2026-12-12 against Google's Gemini API model and deprecation pages
// (ai.google.dev/gemini-api/docs/models, which now redirects to aistudio.google.com/docs/models):
//   gemini-3.8-flash       stable, no shutdown date announced
//   gemini-3.6-flash       stable, no shutdown date announced
//   gemini-3.5-flash-lite  stable, no shutdown date announced
// Dropped from the legacy list:
//   gemini-3.5-flash       retired from AI Studio; the API routes it to gemini-3.6-flash
//   gemini-3.1-flash-lite  shuts down 2027-05-07; replaced by gemini-3.5-flash-lite
// A model ID saved in the browser that is no longer listed here falls back to the default.
export const GEMINI_MODELS = [
  { id: 'gemini-3.8-flash', shortLabel: 'Gemini 3.8 Flash', description: 'Newest, used first' },
  { id: 'gemini-3.6-flash', shortLabel: 'Gemini 3.6 Flash', description: 'Backup if the newest is busy' },
  { id: 'gemini-3.5-flash-lite', shortLabel: 'Gemini 3.5 Flash-Lite', description: 'Lightest backup' },
];

export const DEFAULT_GEMINI_MODEL = GEMINI_MODELS[0].id;
