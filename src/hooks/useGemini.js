import { useCallback, useEffect, useRef, useState } from 'react';
import { KEYS, readString, writeString } from '../lib/storage.js';
import { callGeminiAPI, sanitizeApiKey } from '../lib/ai/gemini.js';
import { GEMINI_MODELS, DEFAULT_GEMINI_MODEL } from '../config/geminiModels.js';

const knownModel = (id) => (GEMINI_MODELS.some((m) => m.id === id) ? id : DEFAULT_GEMINI_MODEL);

/** Saved Gemini key + model. The key lives only in this browser's localStorage and is never logged. */
export function useGemini() {
  const [apiKey, setApiKey] = useState(() => readString(KEYS.geminiKey, ''));
  const [model, setModelState] = useState(() => knownModel(readString(KEYS.geminiModel)));
  const modelRef = useRef(model);
  useEffect(() => {
    modelRef.current = model;
  }, [model]);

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

  const run = useCallback((prompt, opts) => callWith(apiKey, prompt, opts), [apiKey, callWith]);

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
