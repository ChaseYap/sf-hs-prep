import { useEffect, useRef } from 'react';
import { SPRINT_COUNT } from '../config/exams.js';
import { CAPACITY } from '../lib/jar/jarShape.js';
import { inJar, jarNumber, jarStore, useJarStore } from '../lib/jar/jarStore.js';
import { SUBJECTS } from '../lib/jar/subjects.js';
import { clink, metalTink, plink, sealClick, threadTick } from '../lib/jar/clink.js';

const MODE_NAMES = { HOME: 'Home', INFINITE: 'Practice', SPRINT: 'Sprint', CUSTOM: 'Custom test', EXAM: 'Full test or Adaptive', DASHBOARD: 'Progress', IMPORT: 'Import' };
// Testing only, so it is plain on purpose: system colors, a monospace face, square outlined buttons.
const btn = 'border border-current px-2 py-1 text-left disabled:opacity-40';
const row = 'flex flex-wrap gap-1';
const head = 'mt-3 border-t border-current pt-2 font-bold';

/**
 * Konami-code developer HUD. Only in dev builds or with ?dev=1 (see lib/devFlags.js).
 * Bottom-left, so it never covers the practice screen's jar.
 */
export function DevHud({ mode, target, setTarget, onForce, onAutoFinish, onSimulateFull = null, fps, onFps, countForced, onCountForced, jarTotal = 0, dark = false, onTheme = null, onClose }) {
  return (
    <aside
      aria-label="Developer test HUD"
      className="fixed bottom-2 left-2 z-40 max-h-[calc(100dvh-1rem)] w-80 overflow-y-auto border border-current bg-[Canvas] p-2 font-mono text-xs text-[CanvasText]"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold">DEV HUD · {MODE_NAMES[mode] || mode}</span>
        <button type="button" onClick={onClose} className={btn}>
          Hide
        </button>
      </div>
      <p>Simulated runs are labeled and never saved.</p>

      <div className={`${row} mt-2`}>
        <label className="flex items-center gap-1">
          <input type="checkbox" role="switch" checked={fps} onChange={(e) => onFps(e.target.checked)} />
          FPS counter
        </label>
        {onTheme && (
          <button type="button" className={btn} onClick={onTheme}>
            {dark ? 'Light theme' : 'Dark theme'}
          </button>
        )}
      </div>

      <p className={head}>This question</p>
      <label className="flex items-center gap-1">
        <input type="checkbox" role="switch" checked={countForced} onChange={(e) => onCountForced(e.target.checked)} />
        Forced answers count
      </label>
      <p>{countForced ? 'On: saved like real answers.' : 'Off: labeled Simulated, not saved.'}</p>
      <div className={`${row} mt-1`}>
        <button type="button" className={btn} onClick={() => onForce(true)}>
          Force right
        </button>
        <button type="button" className={btn} onClick={() => onForce(false)}>
          Force wrong
        </button>
      </div>

      {mode === 'INFINITE' && <JarControls real={jarTotal} />}

      <p className={head}>Sprint ({SPRINT_COUNT} questions) with a set score</p>
      <div className={row}>
        <button type="button" className={btn} onClick={() => onAutoFinish(26)}>
          Strong, 26 of {SPRINT_COUNT}
        </button>
        <button type="button" className={btn} onClick={() => onAutoFinish(18)}>
          Mixed, 18 of {SPRINT_COUNT}
        </button>
        <button type="button" className={btn} onClick={() => onAutoFinish(SPRINT_COUNT)}>
          Perfect
        </button>
        <button type="button" className={btn} onClick={() => onAutoFinish(0)}>
          Zero
        </button>
      </div>
      <div className={`${row} mt-1 items-center`}>
        <label htmlFor="dev-score">Score</label>
        <input
          id="dev-score"
          type="number"
          min="0"
          max={SPRINT_COUNT}
          value={target}
          onChange={(e) => setTarget(e.target.value)}
          className="w-14 border border-current bg-transparent px-1 py-1"
        />
        <button type="button" className={btn} onClick={() => onAutoFinish(null)}>
          Simulate {target} of {SPRINT_COUNT}
        </button>
      </div>
      {onSimulateFull && (
        <button type="button" className={`${btn} mt-1`} onClick={onSimulateFull}>
          Full HSPT test at the same rate
        </button>
      )}
    </aside>
  );
}

const SOUNDS = [
  ['Plink', () => plink(0.8, 0, Math.random())],
  ['Clink', () => clink(0.8, 0, Math.random())],
  ['Thread tick', () => threadTick(0.6)],
  ['Seal click', sealClick],
  ['Cap tink', metalTink],
];

/**
 * The marble jar beside Practice, for testing: a test offset on top of the real count of right
 * answers (never saved; "Real count" puts it back), marbles of a chosen subject, the lid, turning,
 * a stir test, the quality tier, a scene reload, each sound, and a live readout from the scene.
 * Up to three new marbles fall from the top of the window (when the jar's mouth is on screen);
 * more at once drop in at the mouth. Force right with "Forced answers count" on adds real marbles.
 */
function JarControls({ real }) {
  const offset = useJarStore((s) => s.offset);
  const testLog = useJarStore((s) => s.testLog);
  const tierWant = useJarStore((s) => s.tierWant);
  const info = useJarStore((s) => s.info);
  const shown = Math.max(0, real + offset);
  const here = inJar(shown);
  // Test marbles keep their chosen subjects while the count only grows; going down clears them.
  const setShown = (total, letters = '') => {
    const next = Math.max(0, total) - real;
    jarStore.set({ offset: next, testLog: next > offset && offset >= 0 ? (testLog.padEnd(offset, '?') + letters).slice(0, next) : '' });
  };
  const sealedNow = info ? info.lid === 'sealed' || info.lid === 'closing' : false;
  const bump = (key) => jarStore.set((s) => ({ [key]: s[key] + 1 }));
  return (
    <div data-jar-hud="">
      <p className={head}>Marble jar (test count, never saved)</p>
      <p className="tnum" data-jar-readout="">
        {real} real {offset >= 0 ? '+' : '-'} {Math.abs(offset)} test = {here}/{CAPACITY} in jar {jarNumber(shown)}
        {info ? `. ${info.landed} landed of ${info.count}, ${info.resting ? 'resting' : 'moving'}, lid ${info.lid}, ${info.falls} fell, tier ${info.tier}${tierWant == null ? ' (auto)' : ' (held)'}, ${info.frames} frames` : '. Not loaded'}
      </p>

      <p className="mt-2">Add</p>
      <div className={row}>
        <button type="button" className={btn} onClick={() => setShown(shown + 1)} aria-label="+1, one marble dropped from the top">
          +1
        </button>
        <button type="button" className={btn} onClick={() => setShown(shown + 3)}>
          +3
        </button>
        <button type="button" className={btn} onClick={() => setShown(shown + 5)}>
          +5
        </button>
        <button type="button" className={btn} onClick={() => setShown(shown + 10)}>
          +10
        </button>
      </div>
      <div className={`${row} mt-1`}>
        {SUBJECTS.map((sub) => (
          <button key={sub.key} type="button" className={`${btn} flex items-center gap-1`} onClick={() => setShown(shown + 1, sub.key)}>
            <span aria-hidden="true" className="inline-block size-2.5 rounded-full border border-current" style={{ background: `var(--marble-${sub.name.toLowerCase()})` }} />+{sub.name}
          </button>
        ))}
      </div>

      <p className="mt-2">Count</p>
      <div className={row}>
        <button type="button" className={btn} onClick={() => setShown(shown - here + CAPACITY - 1)} disabled={here === CAPACITY - 1}>
          One short of full
        </button>
        <button type="button" className={btn} onClick={() => setShown(jarNumber(shown) * CAPACITY)}>
          Fill jar
        </button>
        <button type="button" className={btn} onClick={() => setShown(jarNumber(shown) * CAPACITY + 1)}>
          Next jar
        </button>
        <button type="button" className={btn} onClick={() => setShown(0)}>
          Empty
        </button>
        <button type="button" className={btn} onClick={() => jarStore.set({ offset: 0, testLog: '' })} disabled={offset === 0}>
          Real count
        </button>
      </div>

      <p className="mt-2">Act</p>
      <div className={row}>
        <button type="button" className={btn} onClick={() => jarStore.set((s) => ({ lidSeq: s.lidSeq + 1, lidWant: sealedNow ? 'open' : 'sealed' }))}>
          {sealedNow ? 'Open lid' : 'Close lid'}
        </button>
        <button type="button" className={btn} onClick={() => bump('turnSeq')}>
          Turn over
        </button>
        <button type="button" className={btn} onClick={() => bump('stirSeq')}>
          Stir test
        </button>
        <button type="button" className={btn} onClick={() => bump('reloadSeq')}>
          Reload scene
        </button>
      </div>

      <p className="mt-2">Quality tier</p>
      <div className={row} role="group" aria-label="Quality tier">
        {[null, 0, 1, 2].map((t) => (
          <button key={String(t)} type="button" className={btn} aria-pressed={tierWant === t} onClick={() => jarStore.set({ tierWant: t })}>
            {tierWant === t ? '[x] ' : ''}
            {t == null ? 'Auto' : `Tier ${t}`}
          </button>
        ))}
      </div>

      <p className="mt-2">Sounds (silent while the jar's sound is off)</p>
      <div className={row}>
        {SOUNDS.map(([name, play]) => (
          <button key={name} type="button" className={btn} onClick={play}>
            {name}
          </button>
        ))}
      </div>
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
      className="pointer-events-none fixed left-1/2 top-1 z-50 -translate-x-1/2 whitespace-nowrap border border-current bg-[Canvas] px-2 py-0.5 font-mono text-xs text-[CanvasText] tnum"
    >
      measuring...
    </div>
  );
}
