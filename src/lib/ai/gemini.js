// Ported from legacy/index.html.
import { GEMINI_MODELS, DEFAULT_GEMINI_MODEL } from '../../config/geminiModels.js';

/**
 * Calls Google Gemini REST API using the `x-goog-api-key` header so both
 * new Google AI Studio keys (`AQ....`) and legacy `AIza...` keys authenticate
 * cleanly. Includes an AbortController timeout so requests never hang, and
 * automatically falls back across models on 404, 503, or timeout errors.
 */
/** Trim whitespace, strip wrapping quotes, a "Bearer " prefix and non-printable characters. */
export function sanitizeApiKey(raw) {
  return (raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .replace(/[^\x21-\x7E]/g, "");
}

export async function callGeminiAPI(apiKey, promptText, preferredModel = DEFAULT_GEMINI_MODEL, options = {}) {
  const cleanKey = sanitizeApiKey(apiKey);

  if (!cleanKey) {
    throw new Error("Please paste your Google AI Studio API key in the top-right drawer first.");
  }

  const maxOutputTokens = options.maxOutputTokens || 2400;
  const timeoutMs = options.timeoutMs || 15000;

  // Build ordered fallback chain starting with the user's preferred model
  const fallbackOrder = [
    preferredModel,
    ...GEMINI_MODELS.map(m => m.id).filter(id => id !== preferredModel),
  ];

  let lastError = null;

  for (let i = 0; i < fallbackOrder.length; i++) {
    const modelId = fallbackOrder[i];
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:generateContent`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(url, {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "x-goog-api-key": cleanKey,
        },
        body: JSON.stringify({
          contents: [{ parts: [{ text: promptText }] }],
          generationConfig: {
            temperature: 0.45,
            maxOutputTokens,
            thinkingConfig: { thinkingBudget: 0 },
          },
        }),
      });

      clearTimeout(timeoutId);
      const data = await response.json().catch(() => ({}));

      if (!response.ok) {
        const msg = data?.error?.message || `HTTP ${response.status} error`;
        // Retry next fallback model only on 404 (model unavailable) or 503 (overloaded)
        if ((response.status === 404 || response.status === 503) && i < fallbackOrder.length - 1) {
          lastError = new Error(`${modelId}: ${msg}`);
          continue;
        }
        throw new Error(msg);
      }

      const parts = data?.candidates?.[0]?.content?.parts || [];
      const text = parts
        .filter(p => typeof p.text === "string" && !p.thought)
        .map(p => p.text)
        .join("\n")
        .trim();

      if (!text) {
        throw new Error("Gemini returned an empty response. Please try again.");
      }

      return { text, modelUsed: modelId };
    } catch (err) {
      clearTimeout(timeoutId);
      const isAbort = err && (err.name === "AbortError" || /aborted/i.test(err.message || ""));
      const formattedErr = isAbort
        ? new Error(`Connection timed out after ${Math.round(timeoutMs / 1000)}s on ${modelId}. Check your internet connection or try a fallback model.`)
        : err;

      lastError = formattedErr;
      if (
        i < fallbackOrder.length - 1 &&
        (isAbort || /404|not found|no longer available|503|overloaded/i.test(formattedErr?.message || ""))
      ) {
        continue;
      }
      throw formattedErr;
    }
  }

  throw lastError || new Error("Unable to reach Gemini API.");
}
