import { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';
import { SPRINT_COUNT } from '../config/exams.js';
import { CAPACITY } from '../lib/jar/jarShape.js';
import { inJar, jarNumber, jarStore, useJarStore } from '../lib/jar/jarStore.js';

const MODE_NAMES = { HOME: 'Home', INFINITE: 'Practice', SPRINT: 'Sprint', CUSTOM: 'Custom test', EXAM: 'Full test or Adaptive', DASHBOARD: 'Progress', IMPORT: 'Import' };
const base = 'inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full px-3 font-semibold';
const btn = `${base} border border-line bg-surface hover:border-field`;

/**
 * Konami-code developer HUD. Only in dev builds or with ?dev=1 (see lib/devFlags.js).
 * Bottom-left, so it never covers the practice screen's corner jar.
 */
export function DevHud({ mode, target, setTarget, onForce, onAutoFinish, onSimulateFull = null, fps, onFps, countForced, onCountForced, jarTotal = 0, onClose }) {
  return (
    <aside aria-label="Developer test HUD" className="fixed bottom-4 left-4 z-40 w-80 rounded-soft border border-field bg-surface p-4 t-small text-ink">
      <div className="mb-3 flex items-start justify-between gap-3 border-b border-line pb-3">
        <div>
          <p className="font-semibold">Developer HUD</p>
          <p className="text-ink-muted">Simulated runs are labeled and never saved.</p>
        </div>
        <button type="button" onClick={onClose} className="min-h-9 rounded-tight px-1 font-semibold text-accent underline-offset-4 hover:underline">
          Hide
        </button>
      </div>

      <div className="space-y-4">
        <label className="flex items-center justify-between gap-3">
          <span>
            <span className="block font-semibold">FPS counter</span>
            <span className="block text-ink-muted">Stays on screen after Hide.</span>
          </span>
          <input type="checkbox" role="switch" className="switch" checked={fps} onChange={(e) => onFps(e.target.checked)} />
        </label>

        <div className="border-t border-line pt-3">
          <p className="mb-2 text-ink-muted">This question ({MODE_NAMES[mode] || mode})</p>
          <label className="mb-2 flex items-center justify-between gap-3">
            <span>
              <span className="block font-semibold">Forced answers count</span>
              <span className="block text-ink-muted">{countForced ? 'Saved like real answers: they count in your progress.' : 'Off: the run is labeled Simulated and not saved.'}</span>
            </span>
            <input type="checkbox" role="switch" className="switch" checked={countForced} onChange={(e) => onCountForced(e.target.checked)} />
          </label>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={btn} onClick={() => onForce(true)}>
              <Check aria-hidden="true" size={16} strokeWidth={2.75} className="text-success" />
              Force right
            </button>
            <button type="button" className={btn} onClick={() => onForce(false)}>
              <X aria-hidden="true" size={16} strokeWidth={2.75} className="text-error" />
              Force wrong
            </button>
          </div>
        </div>

        {mode === 'INFINITE' && <JarControls real={jarTotal} />}

        <div className="border-t border-line pt-3">
          <p className="mb-2 text-ink-muted">Finish a {SPRINT_COUNT}-question sprint with a set score</p>
          <div className="mb-2 grid grid-cols-2 gap-2">
            <button type="button" className={btn} onClick={() => onAutoFinish(26)}>
              Strong, 26 of {SPRINT_COUNT}
            </button>
            <button type="button" className={btn} onClick={() => onAutoFinish(18)}>
              Mixed, 18 of {SPRINT_COUNT}
            </button>
          </div>
          <div className="flex items-center gap-2">
            <label className="sr-only" htmlFor="dev-score">
              Custom score
            </label>
            <input
              id="dev-score"
              type="number"
              min="0"
              max={SPRINT_COUNT}
              value={target}
              onChange={(e) => setTarget(e.target.value)}
              className="min-h-9 w-16 rounded-tight border border-field bg-surface px-2 text-center tnum"
            />
            <button type="button" className={`${base} flex-1 bg-accent text-accent-contrast`} onClick={() => onAutoFinish(null)}>
              Simulate {target} of {SPRINT_COUNT}
            </button>
          </div>
          {onSimulateFull && (
            <button type="button" className={`${btn} mt-2 w-full`} onClick={onSimulateFull}>
              Full HSPT test at the same rate
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}

/**
 * The marble jar beside Practice, for testing: a test offset on top of the real count of right
 * answers (never saved; Reset puts it back to the real count), the lid, a stir test, and a live
 * readout from the scene. +1 drops a marble from the top of the window (when the jar's mouth is
 * on screen); +5 and more drop in at the mouth. Force right with "Forced answers count" on adds
 * real marbles too.
 */
function JarControls({ real }) {
  const offset = useJarStore((s) => s.offset);
  const info = useJarStore((s) => s.info);
  const shown = Math.max(0, real + offset);
  const setShown = (total) => jarStore.set({ offset: Math.max(0, total) - real });
  const small = `${base} border border-line bg-surface px-2 hover:border-field`;
  const sealedNow = info ? info.lid === 'sealed' || info.lid === 'closing' : false;
  return (
    <div className="border-t border-line pt-3" data-jar-hud="">
      <p className="mb-1 text-ink-muted">Marble jar (test count, never saved)</p>
      <p className="mb-2 tnum" data-jar-readout="">
        {real} real {offset >= 0 ? '+' : '-'} {Math.abs(offset)} test: {inJar(shown)} of {CAPACITY} in jar {jarNumber(shown)}
        {info ? `. ${info.landed} landed of ${info.count}, ${info.resting ? 'resting' : 'moving'}, lid ${info.lid}, ${info.falls} fell, tier ${info.tier}` : '. Not loaded'}
      </p>
      <div className="grid grid-cols-4 gap-2">
        <button type="button" className={small} onClick={() => setShown(shown + 1)} aria-label="+1, one marble dropped from the top">
          +1
        </button>
        <button type="button" className={small} onClick={() => setShown(shown + 5)}>
          +5
        </button>
        <button type="button" className={`${small} col-span-2`} onClick={() => setShown(jarNumber(shown) * CAPACITY)}>
          Fill jar
        </button>
        <button type="button" className={`${small} col-span-2`} onClick={() => setShown(0)}>
          Empty
        </button>
        <button type="button" className={`${small} col-span-2`} onClick={() => jarStore.set((s) => ({ turnSeq: s.turnSeq + 1 }))}>
          Turn over
        </button>
        <button type="button" className={`${small} col-span-2`} onClick={() => jarStore.set((s) => ({ lidSeq: s.lidSeq + 1, lidWant: sealedNow ? 'open' : 'sealed' }))}>
          {sealedNow ? 'Open lid' : 'Close lid'}
        </button>
        <button type="button" className={`${small} col-span-2`} onClick={() => jarStore.set((s) => ({ stirSeq: s.stirSeq + 1 }))}>
          Stir test
        </button>
      </div>
      <button type="button" className={`${btn} mt-2 w-full`} onClick={() => jarStore.set({ offset: 0 })} disabled={offset === 0}>
        Back to the real count
      </button>
    </div>
  );
}

const WINDOW_MS = 1000; // the numbers cover the last second
const SHOW_EVERY_MS = 250;

/**
 * FPS counter for testing (HUD switch). Counts real frames from requestAnimationFrame
 * timestamps, which mark each frame the browser produces, over the last second:
 * - fps: frames in that second.
 * - worst: the longest gap between two frames, in ms.
 * - dropped: refresh slots that got no new frame (a 50 ms gap on a 60 Hz screen is 2 dropped).
 * The refresh period is the shortest gap seen since the counter started (16.7 ms at 60 Hz).
 * It measures the main thread; an animation the compositor runs alone can stay smooth while this
 * shows drops. It writes its text 4 times a second, straight to the DOM, so React never re-renders.
 */
export function FpsMeter() {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    let raf = 0;
    let last = 0;
    let shownAt = 0;
    let period = Infinity;
    let times = [];
    let gaps = [];
    const show = () => {
      const span = gaps.reduce((a, b) => a + b, 0);
      if (!span) return;
      const fps = (gaps.length * 1000) / span;
      const worst = Math.max(...gaps);
      const dropped = gaps.reduce((n, g) => n + Math.max(0, Math.round(g / period) - 1), 0);
      el.textContent = `${fps.toFixed(1)} fps | worst ${worst.toFixed(1)} ms | dropped ${dropped} | ${Math.round(1000 / period)} Hz`;
      el.dataset.fps = fps.toFixed(1); // for the test scripts
      el.dataset.dropped = String(dropped);
    };
    const frame = (t) => {
      raf = requestAnimationFrame(frame);
      if (last) {
        const gap = t - last;
        if (gap >= 4) period = Math.min(period, gap);
        times.push(t);
        gaps.push(gap);
        let cut = 0;
        while (cut < times.length && t - times[cut] > WINDOW_MS) cut++;
        if (cut) {
          times = times.slice(cut);
          gaps = gaps.slice(cut);
        }
      }
      last = t;
      if (t - shownAt >= SHOW_EVERY_MS) {
        shownAt = t;
        show();
      }
    };
    // A hidden tab gets no frames; start the window fresh when it comes back.
    const onVisible = () => {
      last = 0;
      times = [];
      gaps = [];
    };
    document.addEventListener('visibilitychange', onVisible);
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, []);
  return (
    <div
      ref={ref}
      aria-hidden="true"
      data-fps-meter=""
      className="pointer-events-none fixed left-1/2 top-1 z-50 -translate-x-1/2 whitespace-nowrap rounded-tight border border-field bg-surface px-2 py-0.5 font-mono text-xs text-ink tnum"
    >
      measuring...
    </div>
  );
}
