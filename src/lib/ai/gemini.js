// Ported from legacy/index.html, then rebuilt on 2026-12-16 after the AI buttons stopped working.
//
// What broke: Google's newer models reject `thinkingBudget: 0` ("Request contains an invalid
// argument"), and a busy model could hold a request for up to a minute before answering. The app
// waited out each model in turn, then sent the one healthy model a request it refused.
//
// How it works now:
// - Each model gets the thinking setting it accepts (config/geminiModels.js). If Google still
//   calls the request invalid, it is sent once more without one.
// - Replies are streamed. A busy model holds the request before sending anything, so if nothing
//   has started after START_MS the app moves on to the next model; a long answer that has started
//   gets the full time to finish.
// - A key Google refuses fails at once with kind 'key' (the app then opens the key drawer), and is
//   never retried on other models.
// The key goes in the `x-goog-api-key` header (new AI Studio keys start with AQ., older ones with
// AIza). It is never logged.
import { GEMINI_MODELS, DEFAULT_GEMINI_MODEL } from '../../config/geminiModels.js';

/** Most of a model's queue time we wait for its answer to start, before trying the next model. */
const START_MS = 6000;

/** Trim whitespace, strip wrapping quotes, a "Bearer " prefix and non-printable characters. */
export function sanitizeApiKey(raw) {
  return (raw || "")
    .trim()
    .replace(/^["']+|["']+$/g, "")
    .replace(/^Bearer\s+/i, "")
    .replace(/[^\x21-\x7E]/g, "");
}

/**
 * An error with a kind:
 * 'nokey' no key saved; 'key' Google refused the key; 'busy' every model was busy or slow;
 * 'network' Google could not be reached; 'reply' the reply was empty or blocked.
 */
export class GeminiError extends Error {
  constructor(kind, message) {
    super(message);
    this.name = "GeminiError";
    this.kind = kind;
  }
}

/** True when the fix is in the key drawer (no key, or Google refused it). */
export const isKeyProblem = (err) => err?.kind === "key" || err?.kind === "nokey";

const thinkingFor = (id) => GEMINI_MODELS.find((m) => m.id === id)?.thinking;

/** Errors that mean the key itself is wrong, expired, or not allowed to use Gemini. */
function isKeyRejection(status, error) {
  const reason = (error?.details || []).map((d) => d?.reason).join(" ");
  const msg = error?.message || "";
  return (
    status === 401 ||
    status === 403 ||
    /API_KEY_INVALID|API_KEY_EXPIRED|API_KEY_SERVICE_BLOCKED|SERVICE_DISABLED|CONSUMER_SUSPENDED/.test(reason) ||
    /api key (not valid|expired|is invalid)|permission denied|unregistered callers/i.test(msg)
  );
}

/** Reads Gemini's server-sent events into the reply text. */
async function readReply(response) {
  let text = "";
  let blocked = "";
  let finish = "";
  const take = (line) => {
    if (!line.startsWith("data:")) return;
    let evt;
    try {
      evt = JSON.parse(line.slice(5));
    } catch {
      return;
    }
    if (evt.error) {
      const err = new Error(evt.error.message || "Gemini stopped part way.");
      err.status = evt.error.code;
      throw err;
    }
    if (evt.promptFeedback?.blockReason) blocked = evt.promptFeedback.blockReason;
    const cand = evt.candidates?.[0];
    if (cand?.finishReason) finish = cand.finishReason;
    for (const p of cand?.content?.parts || []) {
      if (typeof p.text === "string" && !p.thought) text += p.text;
    }
  };

  if (response.body?.getReader) {
    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buf = "";
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += decoder.decode(value, { stream: true });
      const lines = buf.split(/\r?\n/);
      buf = lines.pop();
      lines.forEach(take);
    }
    take(buf + decoder.decode());
  } else {
    (await response.text()).split(/\r?\n/).forEach(take);
  }
  return { text: text.trim(), blocked, finish };
}

/** One request to one model. Resolves to the text; throws an Error carrying .status when it can. */
async function ask(modelId, cleanKey, promptText, maxOutputTokens, timeoutMs, thinking) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelId)}:streamGenerateContent?alt=sse`;
  const controller = new AbortController();
  let phase = "start";
  const startTimer = setTimeout(() => controller.abort(), Math.min(START_MS, timeoutMs));
  const totalTimer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const generationConfig = { temperature: 0.45, maxOutputTokens };
    if (thinking) generationConfig.thinkingConfig = thinking;
    const response = await fetch(url, {
      method: "POST",
      signal: controller.signal,
      headers: { "Content-Type": "application/json", "x-goog-api-key": cleanKey },
      body: JSON.stringify({ contents: [{ parts: [{ text: promptText }] }], generationConfig }),
    });
    clearTimeout(startTimer);
    phase = "reply";
    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      const err = new Error(data?.error?.message || `HTTP ${response.status} error`);
      err.status = response.status;
      err.error = data?.error;
      throw err;
    }
    const { text, blocked, finish } = await readReply(response);
    if (blocked || finish === "SAFETY" || finish === "PROHIBITED_CONTENT") {
      const err = new Error("Gemini declined to answer that one. Please try again.");
      err.status = "blocked";
      throw err;
    }
    if (!text) {
      const err = new Error("Gemini sent back an empty reply.");
      err.status = "empty";
      throw err;
    }
    return text;
  } catch (err) {
    if (err?.name === "AbortError") {
      const t = new Error(phase === "start" ? `${modelId} did not start answering within ${Math.round(Math.min(START_MS, timeoutMs) / 1000)} s.` : `${modelId} took longer than ${Math.round(timeoutMs / 1000)} s.`);
      t.status = "timeout";
      throw t;
    }
    throw err;
  } finally {
    clearTimeout(startTimer);
    clearTimeout(totalTimer);
  }
}

export async function callGeminiAPI(apiKey, promptText, preferredModel = DEFAULT_GEMINI_MODEL, options = {}) {
  const cleanKey = sanitizeApiKey(apiKey);
  if (!cleanKey) {
    throw new GeminiError("nokey", "Add your free Gemini key first. Everything else works without it.");
  }

  const maxOutputTokens = options.maxOutputTokens || 2400;
  const timeoutMs = options.timeoutMs || 20000;
  const order = [preferredModel, ...GEMINI_MODELS.map((m) => m.id).filter((id) => id !== preferredModel)];
  const problems = [];

  for (const modelId of order) {
    let thinking = thinkingFor(modelId);
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const text = await ask(modelId, cleanKey, promptText, maxOutputTokens, timeoutMs, thinking);
        return { text, modelUsed: modelId };
      } catch (err) {
        const status = err?.status;
        if (status === 400 || status === 401 || status === 403) {
          if (isKeyRejection(status, err.error)) {
            throw new GeminiError("key", `Google did not accept this key: ${err.message} Check it in the key drawer, or make a new one at aistudio.google.com/apikey.`);
          }
          // Most likely a setting this model no longer takes: try once more without one.
          if (status === 400 && thinking) {
            thinking = undefined;
            continue;
          }
        }
        if (err instanceof TypeError && attempt === 0 && !problems.length && /fetch|network|load/i.test(err.message)) {
          throw new GeminiError("network", "Could not reach Google. Check the internet connection and try again.");
        }
        problems.push(`${modelId}: ${err?.message || "failed"}`);
        break; // busy, slow, rate-limited, unavailable or an empty reply: next model
      }
    }
  }

  const allBusy = problems.every((p) => /high demand|overloaded|unavailable|did not start|took longer|quota|rate|exhausted|try again later/i.test(p));
  throw new GeminiError(
    allBusy ? "busy" : "reply",
    allBusy
      ? "Gemini is very busy right now and none of its models answered in time. Please try again in a minute."
      : `Gemini could not answer. ${problems[problems.length - 1] || ""}`.trim(),
  );
}
