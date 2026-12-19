import { Component, lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import { RotateCw, Volume2, VolumeX } from 'lucide-react';
import { useUi } from '../../hooks/useSettings.js';
import { devHudEnabled } from '../../lib/devFlags.js';
import { CAPACITY } from '../../lib/jar/jarShape.js';
import { inJar, jarNumber, jarsFilled, useJarStore } from '../../lib/jar/jarStore.js';
import { setSoundOn, soundOn } from '../../lib/jar/clink.js';
import { SUBJECTS, TRACK_SUBJECTS, jarSubjects } from '../../lib/jar/subjects.js';

const JarScene = lazy(() => import('./JarScene.jsx'));
// How long the page must be still (no scrolling or typing) before the 3D starts up.
const QUIET_MS = 700;

/** Catches a failure inside the 3D scene so it can't take Practice down. */
class SceneBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch() {
    this.props.onError();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** The dev HUD's test offset where the HUD exists, else 0. */
function useJarOffset() {
  const offset = useJarStore((s) => s.offset);
  return devHudEnabled() ? offset : 0;
}

/** The count the jar shows: right answers in all, plus the dev HUD's test offset where the HUD exists. */
export function useJarTotal(total) {
  return Math.max(0, total + useJarOffset());
}

/** What the caption says about the jar, for a total. */
export function jarCaption(total) {
  const n = inJar(total);
  const jar = jarNumber(total);
  const filled = jarsFilled(total);
  if (n === 0) return { main: 'An empty jar', sub: 'Every right answer adds a marble' };
  if (n === CAPACITY) return { main: `Jar ${jar} is full`, sub: `The next right answer starts jar ${jar + 1}` };
  return { main: `${n} of ${CAPACITY} in jar ${jar}`, sub: filled ? `${filled} ${filled === 1 ? 'jar' : 'jars'} filled before this one` : 'Every right answer adds a marble' };
}

// Its height and width are set in index.css (.jar-caption button), so the 44 px touch and tablet sizes there can win.
const iconBtn = 'press inline-flex items-center justify-center gap-1.5 rounded-full border border-line px-2.5 t-small font-semibold text-ink hover:border-field disabled:opacity-50';

/**
 * The marble jar beside Practice: a glass mason jar that gains a marble for every right answer
 * (all of them, in every mode; 40 fill a jar), each colored by its subject. It stands open with
 * its cap beside it; a click (or "Close lid") screws the cap on, and then it can be turned over
 * by dragging or with "Turn over". The live scene loads in idle time after the question is up,
 * and only where live 3D is allowed (JarCorner decides); it fades in once its marbles have settled.
 */
export function JarStage({ total, log = '', counts = {}, exam = 'HSPT', compact = false }) {
  const stageRef = useRef(null);
  const { dark } = useUi();
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [turnSeq, setTurnSeq] = useState(0);
  const [lidReq, setLidReq] = useState({ seq: 0, want: null });
  const [sound, setSound] = useState(soundOn);
  const [mobile] = useState(() => window.matchMedia('(max-width: 767px)').matches);
  const hudTurns = useJarStore((s) => s.turnSeq);
  const hudLid = useJarStore((s) => s.lidSeq);
  const hudLidWant = useJarStore((s) => s.lidWant);
  const stirSeq = useJarStore((s) => s.stirSeq);
  const offset = useJarOffset();
  const shown = Math.max(0, total + offset);
  const count = inJar(shown);
  const testLog = useJarStore((s) => (devHudEnabled() ? s.testLog : ''));
  const reloadSeq = useJarStore((s) => s.reloadSeq);
  const subjects = useMemo(() => jarSubjects(total, log, counts, offset, testLog), [total, log, counts, offset, testLog]);
  const [status, setStatus] = useState(() => ({ lid: count === CAPACITY ? 'sealed' : 'open', pending: 0 }));
  const liveScene = ready && !failed;
  // A marble counts once it lands: the caption waits for the scene's marbles still on their way.
  const caption = jarCaption(Math.max(0, shown - (liveScene ? status.pending : 0)));
  const open = status.lid === 'open';

  // The key: the subjects in this jar, and always the ones this track practices.
  const key = useMemo(() => {
    const have = new Set([...subjects, ...(TRACK_SUBJECTS[exam] || [])]);
    return SUBJECTS.filter((s) => have.has(s.key));
  }, [subjects, exam]);

  // Pull in the 3D once the question has painted and the page has been still for a moment: the
  // scene's start-up (its code, shaders, physics) cost a slow laptop frames when it landed in the
  // middle of a scroll. Any scroll, wheel, swipe or key press starts the wait over.
  useEffect(() => {
    const idle = typeof window.requestIdleCallback === 'function';
    const events = ['scroll', 'wheel', 'touchmove', 'keydown'];
    let timer = 0;
    let idleId = 0;
    const cancelIdle = () => {
      if (idleId) (idle ? window.cancelIdleCallback : clearTimeout)(idleId);
      idleId = 0;
    };
    const stop = () => {
      clearTimeout(timer);
      cancelIdle();
      events.forEach((e) => window.removeEventListener(e, arm, true));
    };
    const start = () => {
      stop();
      setLive(true);
    };
    function arm() {
      clearTimeout(timer);
      cancelIdle();
      timer = setTimeout(() => {
        idleId = idle ? window.requestIdleCallback(start, { timeout: 600 }) : setTimeout(start, 0);
      }, QUIET_MS);
    }
    events.forEach((e) => window.addEventListener(e, arm, { capture: true, passive: true }));
    arm();
    return stop;
  }, []);

  // The dev HUD's "Turn over" and lid buttons.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hudTurns) setTurnSeq((n) => n + 1);
  }, [hudTurns]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (hudLid) setLidReq((r) => ({ seq: r.seq + 1, want: hudLidWant }));
  }, [hudLid, hudLidWant]);

  // The cursor's label follows the lid ("Close" over the open jar, "Turn" over the sealed one).
  useEffect(() => {
    window.dispatchEvent(new Event('cursor:refresh'));
  }, [open]);

  const onError = () => {
    setFailed(true);
    setReady(false);
  };
  const toggleSound = () => {
    setSoundOn(!sound);
    setSound(!sound);
  };
  const toggleLid = () => setLidReq((r) => ({ seq: r.seq + 1, want: open ? 'sealed' : 'open' }));

  return (
    <div className={compact ? 'jar compact' : 'jar'}>
      <div
        ref={stageRef}
        className="jar-stage"
        data-live={liveScene ? 'true' : undefined}
        data-count={count}
        data-lid={status.lid}
        data-cursor={failed ? undefined : open ? 'tag' : 'view'}
        data-cursor-label={open ? 'Close' : 'Turn'}
      >
        {live && !failed && (
          <SceneBoundary key={reloadSeq} onError={onError}>
            <Suspense fallback={null}>
              <JarScene
                stageRef={stageRef}
                count={count}
                jarNo={jarNumber(shown)}
                subjects={subjects}
                mobile={mobile}
                dark={dark}
                turnSeq={turnSeq}
                lidReq={lidReq}
                stirSeq={stirSeq}
                onReady={() => setReady(true)}
                onStatus={setStatus}
                onError={onError}
              />
            </Suspense>
          </SceneBoundary>
        )}
      </div>
      {!failed && (
        <ul className="jar-key" aria-label="Marble colors">
          {key.map((s) => (
            <li key={s.key}>
              <span className="jar-dot" style={{ '--dot': `var(--marble-${s.name.toLowerCase()})` }} aria-hidden="true" />
              {s.name}
            </li>
          ))}
        </ul>
      )}
      <div className="jar-caption">
        <div className="min-w-0">
          <p className="font-semibold tnum">{caption.main}</p>
          <p className="text-ink-muted">{caption.sub}</p>
        </div>
        {!failed && (
          <div className="flex shrink-0 flex-wrap gap-1.5">
            <button type="button" className={iconBtn} onClick={toggleLid} disabled={!ready}>
              {compact ? (open ? 'Close' : 'Open') : open ? 'Close lid' : 'Open lid'}
            </button>
            <button type="button" className={iconBtn} onClick={() => setTurnSeq((n) => n + 1)} disabled={!ready} aria-label="Turn the jar over">
              <RotateCw aria-hidden="true" size={16} strokeWidth={2} />
              {!compact && <span>Turn over</span>}
            </button>
            <button type="button" className={iconBtn} onClick={toggleSound} aria-pressed={sound} aria-label="Marble sounds">
              {sound ? <Volume2 aria-hidden="true" size={16} strokeWidth={2} /> : <VolumeX aria-hidden="true" size={16} strokeWidth={2} />}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
