import { useCallback, useEffect, useRef, useState } from 'react';
import { KEYS, readString, writeString } from '../lib/storage.js';
import { callGeminiAPI, isKeyProblem, sanitizeApiKey } from '../lib/ai/gemini.js';
import { GEMINI_MODELS, DEFAULT_GEMINI_MODEL } from '../config/geminiModels.js';

const knownModel = (id) => (GEMINI_MODELS.some((m) => m.id === id) ? id : DEFAULT_GEMINI_MODEL);

/**
 * Saved Gemini key + model. The key lives only in this browser's localStorage and is never logged.
 * onKeyProblem(message) runs when an AI button finds no key, or Google refuses the saved one, so
 * the app can open the key drawer instead of leaving the button waiting.
 */
export function useGemini({ onKeyProblem } = {}) {
  const [apiKey, setApiKey] = useState(() => readString(KEYS.geminiKey, ''));
  const [model, setModelState] = useState(() => knownModel(readString(KEYS.geminiModel)));
  const modelRef = useRef(model);
  useEffect(() => {
    modelRef.current = model;
  }, [model]);
  const keyProblemRef = useRef(onKeyProblem);
  useEffect(() => {
    keyProblemRef.current = onKeyProblem;
  });

  const setModel = useCallback((id) => {
    const m = knownModel(id);
    modelRef.current = m;
    setModelState(m);
    writeString(KEYS.geminiModel, m);
  }, []);

  /** Call Gemini; if a fallback model answered, remember it (legacy behavior). */
  const callWith = useCallback(
    async (key, prompt, opts) => {
      const res = await callGeminiAPI(key, prompt, modelRef.current, opts);
      if (res.modelUsed && res.modelUsed !== modelRef.current) setModel(res.modelUsed);
      return res;
    },
    [setModel],
  );

  const run = useCallback(
    async (prompt, opts) => {
      try {
        return await callWith(apiKey, prompt, opts);
      } catch (err) {
        if (isKeyProblem(err)) keyProblemRef.current?.(err.kind === 'key' ? err.message : '');
        throw err;
      }
    },
    [apiKey, callWith],
  );

  const saveKey = useCallback((raw) => {
    const clean = sanitizeApiKey(raw);
    setApiKey(clean);
    writeString(KEYS.geminiKey, clean);
    return clean;
  }, []);

  const testKey = useCallback(
    (key) => callWith(key, 'Reply with exactly two words: Ready to study.', { maxOutputTokens: 40, timeoutMs: 10000 }),
    [callWith],
  );

  return { apiKey, hasKey: Boolean(apiKey), model, setModel, run, saveKey, clearKey: () => saveKey(''), testKey };
}
