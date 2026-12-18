import { createContext, useContext, useEffect, useState } from 'react';
import { KEYS, readString, writeString } from '../lib/storage.js';
import { brand } from '../brand.ts';

/** Dark mode: saved choice, else the OS preference (index.html applies it before first paint). */
export function useTheme() {
  const [dark, setDarkState] = useState(() => document.documentElement.classList.contains('dark'));
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    // The browser's own bars follow her choice, not only the OS setting index.html starts from.
    const color = dark ? brand.themeColor.dark : brand.themeColor.light;
    for (const meta of document.querySelectorAll('meta[name="theme-color"]')) meta.setAttribute('content', color);
  }, [dark]);
  const setDark = (d) => {
    writeString(KEYS.theme, d ? 'dark' : 'light');
    setDarkState(d);
  };
  return { dark, setDark, toggle: () => setDark(!dark) };
}

/** 'COMPUTER' (Chromebook) or 'IPAD' (tablet). Legacy values kept so saved choices carry over. */
function detectLayout() {
  const saved = readString(KEYS.layout);
  if (saved === 'COMPUTER' || saved === 'IPAD') return saved;
  const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  return isTouch && window.innerWidth <= 1200 ? 'IPAD' : 'COMPUTER';
}

export function useLayout() {
  const [layout, setLayoutState] = useState(detectLayout);
  const setLayout = (next) => {
    writeString(KEYS.layout, next);
    setLayoutState(next);
  };
  return {
    layout,
    isTablet: layout === 'IPAD',
    setLayout,
    toggle: () => setLayout(layout === 'COMPUTER' ? 'IPAD' : 'COMPUTER'),
  };
}

/** The OS "reduce motion" setting, kept live. */
export function usePrefersReducedMotion() {
  const query = '(prefers-reduced-motion: reduce)';
  const [reduce, setReduce] = useState(() => window.matchMedia?.(query).matches ?? false);
  useEffect(() => {
    const mq = window.matchMedia?.(query);
    if (!mq) return undefined;
    const onChange = () => setReduce(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return reduce;
}

/**
 * Why this device gets reduced animations by default, or null. A low-end device is one with 2 or
 * fewer processor cores or 4 GB or less memory. Settled in F.7: every animation holds 60 fps with
 * the CPU slowed 6x and 10x, so the brief's "4 cores or fewer" would turn motion off on most
 * budget Chromebooks for nothing. With 2 cores, the page shares them with the browser's
 * compositor and raster threads, which CPU throttling can't model, so those stay reduced.
 * Browsers that don't report a value are not counted as low-end. (Chrome caps deviceMemory at 8.)
 */
export function lowEndReason(nav = navigator) {
  const cores = nav.hardwareConcurrency;
  const memory = nav.deviceMemory;
  if (cores && cores <= 2) return `this device has ${cores === 1 ? '1 processor core' : `${cores} processor cores`}`;
  if (memory && memory <= 4) return `this device has ${memory} GB of memory`;
  return null;
}

/**
 * The "Reduce animations" setting. Her own choice ('on' or 'off') always wins. Until she makes
 * one it is automatic: on when the OS asks for reduced motion or the device is low-end.
 */
export function useReduceMotion() {
  const osReduce = usePrefersReducedMotion();
  const [choice, setChoiceState] = useState(() => {
    const saved = readString(KEYS.reduceMotion);
    return saved === 'on' || saved === 'off' ? saved : 'auto';
  });
  const lowEnd = lowEndReason();
  const autoReason = osReduce ? 'this device asks for reduced motion' : lowEnd;
  const reduce = choice === 'on' || (choice === 'auto' && Boolean(autoReason));
  const setChoice = (next) => {
    writeString(KEYS.reduceMotion, next === 'auto' ? null : next);
    setChoiceState(next);
  };
  return { reduce, choice, autoReason, setChoice };
}

export const UiContext = createContext({ isTablet: false, dark: false, reduceMotion: false });
export const useUi = () => useContext(UiContext);
