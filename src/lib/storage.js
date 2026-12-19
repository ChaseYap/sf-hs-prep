// localStorage wrappers that never throw (private mode, quota, disabled storage).
// Keys keep the legacy names so saved settings carry over when served from the same origin.
export const KEYS = {
  theme: 'sfprep_theme',
  layout: 'sfprep_ui_layout',
  reduceMotion: 'sfprep_reduce_motion', // 'on' | 'off'; absent = automatic

  geminiKey: 'sfprep_gemini_key',
  geminiModel: 'sfprep_gemini_model',
  imported: 'sfprep_imported_v1',
  progress: 'sfprep_progress_v1',
  devFps: 'sfprep_dev_fps', // 'on' while the dev HUD's FPS counter is shown
  devCountForced: 'sfprep_dev_count_forced', // 'off' when HUD-forced answers should be simulated (default: they count)
  simQuestions: 'sfprep_sim_questions_v1', // a full HSPT test in progress: its sections and questions
  simState: 'sfprep_sim_state_v1', // ...and where she is in it (answers, clock)
  simLanguageMinutes: 'sfprep_sim_language_min',
  adaptiveLevel: 'sfprep_adaptive_level_v1', // { reading: 2, math: 3 }: where the next Star session starts
  jarSound: 'sfprep_jar_sound', // 'off' when the marble jar's clinks are switched off (default on)
};

export function readString(key, fallback = null) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? fallback : v;
  } catch {
    return fallback;
  }
}

export function writeString(key, value) {
  try {
    if (value === null || value === undefined || value === '') localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    /* storage unavailable: keep working in memory */
  }
}

/** Saves JSON; returns false when storage is full or unavailable, so the caller can say so. */
export function writeJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function readJson(key) {
  try {
    const v = localStorage.getItem(key);
    return v === null ? null : JSON.parse(v);
  } catch {
    return null;
  }
}
