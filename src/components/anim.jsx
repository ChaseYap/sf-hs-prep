// Shared motion pieces (brief section C). Feedback takes 120 to 250 ms, view changes at most 400 ms.
// Only transform and opacity move, plus the check mark's stroke as it draws in. With reduced
// motion, <MotionConfig skipAnimations> in App makes every Motion animation jump to its end, and
// the pieces here that animate by hand (count-up, confetti) check `reduceMotion` themselves.
//
// The app uses Motion's small `m` components inside <LazyMotion>; the animation and layout code
// loads as its own chunk once the first screen is up (loadMotionFeatures). Until it arrives,
// `m` components just render their final state, so nothing may start hidden before then:
// entrances check motionReady() and skip their hidden first frame when it's false.
import { createContext, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { m } from 'motion/react';
import { useUi } from '../hooks/useSettings.js';
import { afterIntro } from '../lib/introGate.js';

let featuresReady = false;
let featuresPromise = null;
/**
 * For <LazyMotion features>: fetches Motion's features once Home's load sequence has played,
 * when the browser is next idle (or within 1.2 s).
 */
export function loadMotionFeatures() {
  featuresPromise ??= afterIntro.then(
    () =>
      new Promise((resolve) => {
        const go = () =>
          import('../lib/motionFeatures.js').then((mod) => {
            featuresReady = true;
            document.documentElement.dataset.motion = 'ready'; // for the test scripts
            resolve(mod.default);
          });
        if ('requestIdleCallback' in window) requestIdleCallback(go, { timeout: 1200 });
        else setTimeout(go, 300);
      }),
  );
  return featuresPromise;
}
/** True once Motion can animate. Read at render time by entrances that start hidden. */
export const motionReady = () => featuresReady;

/** A press: settles in about 150 ms. */
export const SPRING_PRESS = { type: 'spring', stiffness: 700, damping: 30, mass: 0.6 };
/** Entrances and view changes. */
export const EASE_OUT = [0.22, 1, 0.36, 1]; // --ease-out in styles/tokens.css
const easeOutCubic = (t) => 1 - (1 - t) ** 3;

/** A check mark whose stroke draws in (set `draw` false to show it already drawn). */
export function DrawnCheck({ size = 18, strokeWidth = 2.75, delay = 0, draw = true, className = '' }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`shrink-0 ${className}`}
    >
      {/* Hidden until it starts drawing: a zero-length dash would show round-cap dots at both ends. */}
      <m.path
        d="M20 6 9 17l-5-5"
        initial={draw && featuresReady ? { pathLength: 0, opacity: 0 } : false}
        animate={{ pathLength: 1, opacity: 1 }}
        transition={{ pathLength: { duration: 0.22, ease: 'easeOut', delay }, opacity: { duration: 0.01, delay } }}
      />
    </svg>
  );
}

/**
 * The question panel's layout settings, for its children. `dep` is what its layout animations
 * depend on (the question and whether it's answered): Motion only measures when it changes, so
 * the once-a-second test clock costs nothing. `still` means no layout animation at all (timed
 * tests, reduced motion); `calm` means a timed test.
 */
export const PanelLayout = createContext({ dep: undefined, still: false, calm: false });

/** Content that slides open under the question (the parent panel animates its size as a layout change). */
export function Reveal({ children, delay = 0, className = '' }) {
  const { dep, still } = useContext(PanelLayout);
  return (
    <m.div
      layout={still ? false : 'position'}
      layoutDependency={dep}
      initial={featuresReady ? { opacity: 0, y: -8 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.22, ease: EASE_OUT, delay }}
      className={className}
    >
      {children}
    </m.div>
  );
}

/**
 * A number that counts up from 0 (when `play`). Writes the text directly, so React doesn't
 * re-render each frame; screen readers get the final number only.
 */
export function CountUp({ value, play = true, duration = 0.6, delay = 0 }) {
  const ref = useRef(null);
  const { reduceMotion } = useUi();
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (!play || reduceMotion || value === 0) {
      el.textContent = String(value);
      return undefined;
    }
    el.textContent = '0';
    // Writes only when the shown number changes, so a score of 20 costs about 20 small paints.
    let raf = 0;
    let start = 0;
    let shown = 0;
    const step = (now) => {
      start ||= now + delay * 1000;
      const t = Math.min(1, Math.max(0, (now - start) / (duration * 1000)));
      const n = Math.round(easeOutCubic(t) * value);
      if (n !== shown) el.textContent = String((shown = n));
      if (t < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, play, duration, delay, reduceMotion]);
  return (
    <>
      <span ref={ref} aria-hidden="true">
        {value}
      </span>
      <span className="sr-only">{value}</span>
    </>
  );
}

let confettiModule = null;
/** A color token as sRGB hex (the tokens are OKLCH; canvas-confetti only takes hex). */
function tokenHex(name) {
  const c = document.createElement('canvas');
  c.width = c.height = 1;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;
  ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#000';
  ctx.fillRect(0, 0, 1, 1);
  const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
  return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
/**
 * One small burst in the page's own colors. canvas-confetti loads the first time it's needed and
 * draws in a worker (OffscreenCanvas), so it stays off the main thread where it can.
 */
export async function fireConfetti() {
  confettiModule ??= import('canvas-confetti');
  const { default: confetti } = await confettiModule;
  const colors = ['--accent', '--text', '--hero-mid', '--surface-2'].map(tokenHex).filter(Boolean);
  return confetti({
    particleCount: 60,
    spread: 70,
    startVelocity: 34,
    ticks: 160,
    scalar: 0.9,
    origin: { x: 0.5, y: 0.32 },
    colors: colors.length ? colors : undefined,
    disableForReducedMotion: true,
  });
}

/** Stops a burst early (leaving the results screen). */
export function stopConfetti() {
  confettiModule?.then((m) => m.default.reset()).catch(() => {});
}

const PLAYED = new Set();
/**
 * True the first time a screen with this key is shown in this visit, false after: a results
 * screen she comes back to appears finished instead of counting up and celebrating again.
 */
export function useFirstShow(key) {
  const [first] = useState(() => !PLAYED.has(key));
  useEffect(() => {
    PLAYED.add(key);
  }, [key]);
  return first;
}

/** Fires confetti once after `delayMs` when `when` holds, unless reduced motion is on. */
export function useConfetti(when, delayMs) {
  const { reduceMotion } = useUi();
  useEffect(() => {
    if (!when || reduceMotion) return undefined;
    const t = setTimeout(fireConfetti, delayMs);
    return () => {
      clearTimeout(t);
      stopConfetti();
    };
  }, [when, delayMs, reduceMotion]);
}
