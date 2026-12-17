import { useEffect, useRef, useState } from 'react';
import { MARBLE_GROUPS } from '../config/exams.js';
import { useUi } from '../hooks/useSettings.js';
import { afterIntro } from '../lib/introGate.js';
import { JAR_VISIBLE_MAX, addGroups, groupCountsFrom, groupTotal, subtractGroups, visibleMarbles } from '../lib/jarGeometry.js';
import { testId, testMarbles } from '../lib/progress.js';
import { JarArt, JarBack, JarFront, StaticMarbles, fillOf } from './JarArt.jsx';

// The marble jar. With reduced motion it is the static SVG jar. Otherwise the static jar shows
// first, matter-js loads when the browser is idle, the marbles are pre-stepped until settled,
// and the canvas takes over. Any later rise in `counts` drops the new marbles in live.

const loadPhysics = () => import('../lib/jarPhysics.js');

/** Runs `fn` once Home's load sequence has played and the browser is idle. Returns a cancel. */
function whenIdle(fn) {
  let cancelled = false;
  let idleId = null;
  afterIntro.then(() => {
    if (cancelled) return;
    idleId = window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 800 }) : setTimeout(fn, 150);
  });
  return () => {
    cancelled = true;
    if (idleId !== null) (window.cancelIdleCallback || clearTimeout)(idleId);
  };
}
/** The browser's next idle moment (setup work between frames, not inside one). */
const idleMoment = () => new Promise((r) => (window.requestIdleCallback ? window.requestIdleCallback(() => r(), { timeout: 200 }) : setTimeout(r, 50)));

const keyOf = (c) => MARBLE_GROUPS.map((g) => c[g.id] || 0).join(',');

/** Group ids for these per-group counts, in random order: the marbles to drop. */
function expand(counts) {
  const ids = MARBLE_GROUPS.flatMap((g) => Array(counts[g.id] || 0).fill(g.id));
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}

// Results pour their marbles once per test, not again when she comes back to the same results.
const POURED = new Set();

const plural = (n) => `${n} ${n === 1 ? 'marble' : 'marbles'}`;

/**
 * counts:  lifetime marbles per color group ({ verbal: 12, ... }), including any in `pour`.
 * pour:    marbles per group, already inside `counts`, that pour in after the jar appears.
 * pourKey: the test's id, so a pour happens only once.
 * paused:  stops the physics loop (it also pauses itself off screen and in hidden tabs).
 * intro:   Home's first load: the still marbles settle in (CSS). Physics always waits until that
 *          load sequence is over (lib/introGate.js), so its setup never competes with it.
 */
export function MarbleJar(props) {
  const { reduceMotion } = useUi();
  if (reduceMotion) return <JarArt groupCounts={props.counts} className={props.className} />;
  return <PhysicsJar {...props} />;
}

function PhysicsJar({ counts, pour = null, pourKey = '', className = '', paused = false, pourDelay = 450, intro = false }) {
  const { dark } = useUi();
  const wrapRef = useRef(null);
  const canvasRef = useRef(null);
  const simRef = useRef(null);
  const countsRef = useRef(counts);
  const shownRef = useRef(null);
  const timersRef = useRef([]);
  const pauseRef = useRef({ prop: paused, offscreen: false, hidden: false });
  const droppedRef = useRef(0);
  const [base] = useState(() => (pour && !POURED.has(pourKey) ? subtractGroups(counts, pour) : counts));
  const [ready, setReady] = useState(false);
  const [staticOn, setStaticOn] = useState(true);
  const [glowTotal, setGlowTotal] = useState(() => groupTotal(base));
  const total = groupTotal(counts);
  const key = keyOf(counts);

  const applyPause = () => {
    const p = pauseRef.current;
    simRef.current?.setPaused(p.prop || p.offscreen || p.hidden);
  };

  const dropAll = (ids, delay, gap) => {
    ids.forEach((g, i) => {
      const t = setTimeout(() => {
        simRef.current?.drop(g);
        droppedRef.current += 1;
        if (wrapRef.current) wrapRef.current.dataset.dropped = String(droppedRef.current);
      }, delay + i * gap);
      timersRef.current.push(t);
    });
  };

  // Load matter-js, fill and settle once; observers pause the loop when nobody can see it.
  useEffect(() => {
    let cancelled = false;
    let sim = null;
    let ro = null;
    let io = null;
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    const onVisibility = () => {
      pauseRef.current.hidden = document.hidden;
      applyPause();
    };
    const cancelIdle = whenIdle(async () => {
      try {
        const { createJarSim } = await loadPhysics();
        await idleMoment(); // loading and setting up in separate idle moments
        if (cancelled) return;
        sim = createJarSim(canvas);
        simRef.current = sim;
        sim.resize();
        ro = new ResizeObserver(() => sim.resize());
        ro.observe(wrap);
        io = new IntersectionObserver(([e]) => {
          pauseRef.current.offscreen = !e.isIntersecting;
          applyPause();
        });
        io.observe(wrap);
        document.addEventListener('visibilitychange', onVisibility);
        onVisibility();
        await sim.fill(visibleMarbles(base), groupTotal(base) * 7919 + 17);
        if (cancelled) return;
        const now = countsRef.current;
        shownRef.current = now;
        setReady(true);
        timersRef.current.push(setTimeout(() => setStaticOn(false), 260));
        const pending = expand(subtractGroups(now, base));
        if (pending.length) {
          if (pourKey) POURED.add(pourKey);
          const gap = pending.length <= 20 ? 120 : Math.max(45, 2400 / pending.length);
          dropAll(pending, pourDelay, gap);
        }
        setGlowTotal(groupTotal(now));
      } catch (err) {
        // If the physics code can't load (offline before it was cached), the static jar stays.
        if (!cancelled) console.warn('Marble jar: showing the still jar instead of physics.', err);
      }
    });
    return () => {
      cancelled = true;
      cancelIdle();
      timersRef.current.forEach(clearTimeout);
      timersRef.current = [];
      ro?.disconnect();
      io?.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      sim?.destroy();
      simRef.current = null;
    };
    // Runs once: later changes go through the effects below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Live drops: a right answer raises `counts`, and the new marble falls in.
  useEffect(() => {
    countsRef.current = counts;
    const sim = simRef.current;
    if (!ready || !sim) return;
    const shown = shownRef.current;
    shownRef.current = counts;
    if (MARBLE_GROUPS.some((g) => (counts[g.id] || 0) < (shown[g.id] || 0))) {
      sim.fill(visibleMarbles(counts), groupTotal(counts) * 7919 + 17);
    } else {
      const ids = expand(subtractGroups(counts, shown));
      if (ids.length) dropAll(ids, 0, 140);
    }
    setGlowTotal(groupTotal(counts));
    // `key` stands in for the counts object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ready]);

  // Theme switch: re-read the marble colors once the new theme class is on <html>.
  useEffect(() => {
    if (!ready) return undefined;
    const id = requestAnimationFrame(() => simRef.current?.recolor());
    return () => cancelAnimationFrame(id);
  }, [dark, ready]);

  useEffect(() => {
    pauseRef.current.prop = paused;
    applyPause();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paused]);

  const shake = () => {
    simRef.current?.shake();
    wrapRef.current?.animate?.(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-2.5deg)' }, { transform: 'rotate(2deg)' }, { transform: 'rotate(-1deg)' }, { transform: 'rotate(0deg)' }],
      { duration: 450, easing: 'ease-in-out' },
    );
  };

  const layer = 'pointer-events-none absolute inset-0 h-full w-full';
  return (
    <div ref={wrapRef} data-jar={ready ? 'physics' : 'static'} className={`relative aspect-[5/6] ${className}`} style={{ transformOrigin: '50% 92%' }}>
      <JarBack fill={fillOf(Math.min(glowTotal, JAR_VISIBLE_MAX))} className={layer} />
      <canvas ref={canvasRef} className={layer} />
      {staticOn && <StaticMarbles groupCounts={base} className={`${layer} transition-opacity duration-200 ${ready ? 'opacity-0' : ''} ${intro ? 'intro-settle' : ''}`} />}
      <JarFront className={layer} />
      <button type="button" onClick={shake} aria-label={`Shake the marble jar (${plural(total)})`} className="absolute inset-0 cursor-pointer rounded-soft" />
    </div>
  );
}

/** Small jar in the corner of the practice screen (and untimed instant-feedback tests). */
export function CornerJar({ counts, label = 'Your jar', children }) {
  // On wide screens it sits in the bottom-right corner, raised above the "Powered by Netlify"
  // badge that Netlify's free plan adds to the same corner (about 56 px tall with its margin).
  return (
    <aside aria-label={label} className="mx-auto mt-8 flex max-w-[46rem] items-center gap-3 xl:fixed xl:bottom-20 xl:right-6 xl:mt-0">
      <MarbleJar counts={counts} className="w-[4.5rem] shrink-0" />
      <div className="t-small">{children}</div>
    </aside>
  );
}

/**
 * The results jar for a finished sprint or custom test, or nothing for a simulated (dev HUD)
 * run. The test is saved just after the results first render (App's effect). Until then the jar
 * shows the saved marbles plus this test's, the same total the save then makes, so the jar is
 * in the results' first frame and isn't built one frame later in the middle of the count-up.
 */
export function TestResultsJar({ kind, state, progress, live = false }) {
  if (state.meta.simulated || !state.questions.length) return null;
  const id = testId(kind, state.startedAt);
  const earned = groupCountsFrom(testMarbles(state.questions, state.answers));
  const saved = groupCountsFrom(progress.marbles);
  const counts = progress.sessions.some((s) => s.id === id) ? saved : addGroups(saved, earned);
  return <ResultsJar counts={counts} earned={earned} pourKey={id} live={live} />;
}

/** At most this many marbles pour in on results (a full test can earn 250); the rest are already in. */
const MAX_POUR = 40;

/** `earned` scaled down to MAX_POUR in all, keeping each color's share. */
function capPour(earned) {
  const total = groupTotal(earned);
  if (total <= MAX_POUR) return earned;
  const entries = Object.entries(earned).map(([g, n]) => [g, (n * MAX_POUR) / total]);
  const out = Object.fromEntries(entries.map(([g, x]) => [g, Math.floor(x)]));
  let left = MAX_POUR - groupTotal(out);
  for (const [g] of [...entries].sort((a, b) => (b[1] % 1) - (a[1] % 1))) {
    if (left-- <= 0) break;
    out[g] += 1;
  }
  return out;
}

/**
 * Beside the score on results. `earned` is this test's marbles per group. They pour in once,
 * unless they already dropped in live during the test (`live`).
 */
export function ResultsJar({ counts, earned, pourKey, live = false }) {
  const added = groupTotal(earned);
  const pour = live ? null : capPour(earned);
  return (
    <div className="flex items-center gap-3">
      <MarbleJar counts={counts} pour={pour} pourKey={pourKey} className="w-[5.5rem] shrink-0" />
      <p className="t-small">
        <span className="block font-semibold tnum">{added ? `${plural(added)} added` : 'No new marbles'}</span>
        <span className="text-ink-muted">{added ? 'to your jar' : 'Right answers add them'}</span>
      </p>
    </div>
  );
}
