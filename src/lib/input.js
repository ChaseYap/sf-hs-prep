import { createContext, useContext, useEffect, useLayoutEffect, useRef } from 'react';

// ---------------------------------------------------------------------------
// Konami code: ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight
//              ArrowLeft ArrowRight B A Enter
// ---------------------------------------------------------------------------
export const KONAMI_SEQUENCE = [
  'ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown',
  'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight',
  'b', 'a', 'Enter',
];
const ARROW_COUNT = 8;

/**
 * Returns step(key) -> 'complete' | 'consumed' | 'progress' | 'reset'.
 * 'consumed' means the key was the B/A after all eight arrows, so it must not
 * also answer a question (the legacy app answered "B" while you typed the code).
 */
export function createKonamiTracker() {
  let buffer = [];
  return function step(rawKey) {
    const key = rawKey.length === 1 ? rawKey.toLowerCase() : rawKey;
    if (key === KONAMI_SEQUENCE[buffer.length]) {
      buffer.push(key);
      if (buffer.length === KONAMI_SEQUENCE.length) {
        buffer = [];
        return 'complete';
      }
      return buffer.length > ARROW_COUNT ? 'consumed' : 'progress';
    }
    // Wrong key resets; a fresh ArrowUp starts a new attempt.
    buffer = key === 'ArrowUp' ? ['ArrowUp'] : [];
    return 'reset';
  };
}

// ---------------------------------------------------------------------------
// Keyboard and swipe routing: App owns the listeners, the active mode registers handlers.
// ---------------------------------------------------------------------------
export const InputContext = createContext(null);

export function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
}

/** Enter/Space on a focused control (other than an answer option) keeps its native click. */
export function shouldYieldToFocused(e) {
  if (e.key !== 'Enter' && e.key !== ' ') return false;
  const el = e.target instanceof Element ? e.target : null;
  if (!el) return false;
  const control = el.closest('button, a, [role="button"], summary');
  return Boolean(control && !control.hasAttribute('data-option'));
}

const OPTION_KEYS = { a: 0, 1: 0, b: 1, 2: 1, c: 2, 3: 2, d: 3, 4: 3 };

/** A–D or 1–4 -> option index, else null. Ignores Ctrl/Alt/Meta so Ctrl+C never answers "C". */
export function optionFromKey(e) {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const k = e.key.toLowerCase();
  return k in OPTION_KEYS ? OPTION_KEYS[k] : null;
}

/** Register keyboard/swipe handlers for the mounted mode. */
export function useModeInput(handlers) {
  const slot = useContext(InputContext);
  const latest = useRef(handlers);
  useLayoutEffect(() => {
    latest.current = handlers;
  });
  useEffect(() => {
    const entry = {
      key: (e) => latest.current.onKey?.(e),
      swipeLeft: () => latest.current.onSwipeLeft?.(),
      swipeRight: () => latest.current.onSwipeRight?.(),
    };
    slot.current = entry;
    return () => {
      if (slot.current === entry) slot.current = null;
    };
  }, [slot]);
}
