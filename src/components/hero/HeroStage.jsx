import { Component, lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { allowsRichMotion, hasWebGL } from '../../lib/capabilities.js';
import { useUi } from '../../hooks/useSettings.js';
import { modeLabel } from '../Header.jsx';
import { DESK, PIECE } from './deskLinks.js';
// Stills of the settled scene (scripts/stills.mjs makes them): wide for the 12:5 stage, phone for
// the 16:10 phone stage, in each theme.
import wideLight from '../../assets/hero/desk-wide-light.jpg';
import phoneLight from '../../assets/hero/desk-phone-light.jpg';
import wideDark from '../../assets/hero/desk-wide-dark.jpg';
import phoneDark from '../../assets/hero/desk-phone-dark.jpg';

const DeskScene = lazy(() => import('./DeskScene.jsx'));

/** Catches a failure inside the 3D scene so it can't take the page down. */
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

/**
 * The hero's 3D stage (engine from interactive-3d-hero). A still of the settled desk shows first,
 * and stays for reduced motion, save-data, low-power devices and no (or software) WebGL. The live
 * scene loads in idle time on top and fades in once its first frame is drawn. The pieces start
 * above the frame and are held until then; they take about 0.45 s to fall into view, so the
 * 280 ms fade of the still is over before they arrive.
 *
 * On a slow device the scene can take seconds to arrive, and a drop that late lands while she is
 * already reading. So if it isn't ready within LATE_MS of mounting, the live scene is taken down
 * again, the still stays, and the drop waits for "Drop them again".
 *
 * Every piece belongs to a screen (deskLinks). With a mouse, moving pushes, and resting on a piece
 * outlines it and names its screen beside the cursor; a click opens that screen. On touch, a tap
 * outlines the piece and shows a button to its screen. The key under the stage lists the same
 * screens for everyone (keyboard, screen readers, the still), and hovering one outlines its pieces.
 */
const LATE_MS = 4000;
const still = (wide, phone, className) => (
  <picture className={className}>
    <source media="(max-width: 767px)" srcSet={phone} width={780} height={488} />
    <img className="hero-still" src={wide} alt="" width={1440} height={600} fetchPriority="high" decoding="async" />
  </picture>
);

export function HeroStage({ exam, onNavigate }) {
  const stageRef = useRef(null);
  const { reduceMotion, dark } = useUi();
  const [live, setLive] = useState(false);
  const [ready, setReady] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [dropKey, setDropKey] = useState(0);
  const [late, setLate] = useState(false);
  const mountedAt = useRef(0);
  const asked = useRef(false);
  /** Screen of the piece under a resting mouse. */
  const [hover, setHover] = useState(null);
  /** The piece last tapped on touch. */
  const [tap, setTap] = useState(null);
  /** Screen whose key entry is hovered or focused. */
  const [keyOn, setKeyOn] = useState(null);
  /** This device gets the still only (reduced motion, save-data, low power, no real GPU). */
  const [stillOnly, setStillOnly] = useState(false);

  useEffect(() => {
    const rich = allowsRichMotion(reduceMotion) && hasWebGL();
    // One-time capability decision after mount.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setStillOnly(!rich);
    if (!rich) return undefined;
    setMobile(window.matchMedia('(max-width: 767px)').matches);
    mountedAt.current = performance.now();
    const start = () => setLive(true);
    // Let the page's first paint and the hero text settle before pulling in 3D.
    const idle = typeof window.requestIdleCallback === 'function';
    const id = idle ? window.requestIdleCallback(start, { timeout: 400 }) : setTimeout(start, 120);
    return () => (idle ? window.cancelIdleCallback(id) : clearTimeout(id));
  }, [reduceMotion]);

  // Turning on Reduce animations takes the live scene down; the still stays.
  useEffect(() => {
    if (!reduceMotion) return;
    setLive(false);
    setReady(false);
    setHover(null);
    setTap(null);
  }, [reduceMotion]);

  // The cursor reads its label when it crosses into an element; the label changes here while it
  // sits still over the canvas, so tell it to look again.
  useEffect(() => {
    window.dispatchEvent(new Event('cursor:refresh'));
  }, [hover]);

  // If the scene fails (WebGL lost, the physics engine erroring), take it down for good: the still
  // comes back and the page carries on.
  const [failed, setFailed] = useState(false);
  const onError = () => {
    setFailed(true);
    setReady(false);
    setLate(false);
    setHover(null);
    setTap(null);
  };

  const onReady = () => {
    if (!asked.current && performance.now() - mountedAt.current > LATE_MS) {
      setLive(false);
      setLate(true);
      return;
    }
    setLate(false);
    setReady(true);
  };

  const onPick = (pick, how) => {
    if (how === 'hover') setHover(pick?.mode ?? null);
    else if (how === 'tap') setTap(pick);
    else if (pick) onNavigate(pick.mode);
  };

  const drop = () => {
    setTap(null);
    if (live) {
      setDropKey((k) => k + 1);
      return;
    }
    asked.current = true;
    setLive(true);
  };

  const showing = live && ready && !failed;
  const label = (mode) => modeLabel(mode, exam);

  return (
    <div className="hero-figure">
      <div
        ref={stageRef}
        className="hero-stage"
        data-cursor={live && !failed ? (hover ? 'tag' : 'view') : undefined}
        data-cursor-label={hover ? label(hover) : 'Push'}
        data-live={showing ? 'true' : 'false'}
        data-still-only={stillOnly ? 'true' : undefined}
      >
        {still(wideLight, phoneLight, 'hero-still-light')}
        {still(wideDark, phoneDark, 'hero-still-dark')}
        {live && !failed && (
          <div className="hero-canvas">
            <SceneBoundary onError={onError}>
              <Suspense fallback={null}>
                <DeskScene
                  stageRef={stageRef}
                  mobile={mobile}
                  dark={dark}
                  dropKey={dropKey}
                  hold={!ready}
                  onReady={onReady}
                  onError={onError}
                  highlight={showing ? keyOn : null}
                  onPick={onPick}
                />
              </Suspense>
            </SceneBoundary>
          </div>
        )}
        {showing && tap && (
          <button type="button" className="hero-chip" onClick={() => onNavigate(tap.mode)}>
            <span>
              {PIECE[tap.kind]}: open {label(tap.mode)}
            </span>
            <ArrowRight aria-hidden="true" size={16} strokeWidth={2} />
          </button>
        )}
        {!failed && ((live && ready) || late) && (
          <button
            type="button"
            className="hero-drop press inline-flex min-h-10 items-center rounded-full border border-line px-4 t-small font-semibold text-ink hover:border-field"
            onClick={drop}
          >
            Drop them again
          </button>
        )}
      </div>
      <div className="hero-key">
        <div className="hero-key-head">
          <span id="desk-key-title">What&rsquo;s on the desk, by screen</span>
          <span className="hero-key-hint" aria-hidden="true">
            <span className="hint-fine">Rest on a piece to name it</span>
            <span className="hint-touch">Tap a piece to name it</span>
          </span>
        </div>
        <ul aria-labelledby="desk-key-title">
          {DESK.map((d) => (
            <li key={d.mode}>
              <button
                type="button"
                className="press"
                data-on={hover === d.mode || tap?.mode === d.mode ? 'true' : undefined}
                onClick={() => onNavigate(d.mode)}
                onPointerEnter={() => setKeyOn(d.mode)}
                onPointerLeave={() => setKeyOn((v) => (v === d.mode ? null : v))}
                onFocus={() => setKeyOn(d.mode)}
                onBlur={() => setKeyOn((v) => (v === d.mode ? null : v))}
              >
                {label(d.mode)} <span className="piece">{d.pieces}</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
