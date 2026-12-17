import { useEffect, useMemo, useRef, useState } from 'react';
import { useUi } from '../../hooks/useSettings.js';
import { afterIntro } from '../../lib/introGate.js';
import { groupTotal } from '../../lib/jarGeometry.js';
import { BODY_CAP, heroMarbles } from '../../lib/jar3d.js';
import { JarPoster } from './JarPoster.jsx';

// Home's marble jar. A still picture (JarPoster) shows at once. When the browser is idle after
// Home's load sequence, devices that can run it load the 3D scene (three.js, React Three Fiber,
// Rapier physics), which fades in over the picture once it has drawn. With reduced animations,
// without WebGL, with a software renderer or with Data Saver on, the picture is the jar.

const loadScene = () => import('./JarScene.jsx');

/** Can this device draw the 3D jar well? No WebGL 2, or a software renderer, means no. */
function webglCapable() {
  try {
    if (navigator.connection?.saveData) return false;
    const c = document.createElement('canvas');
    const gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return false;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const renderer = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return !/swiftshader|llvmpipe|softpipe|software|basic render/i.test(renderer);
  } catch {
    return false;
  }
}

/**
 * Where the 3D jar starts: phones and narrow screens start one quality step down with the
 * fewest moving marbles; 4-core laptops (most Chromebooks) one step down with a middle count.
 */
function startQuality() {
  const coarse = window.matchMedia?.('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency || 4;
  if (coarse || window.innerWidth < 640) return { tier: 2, bodies: BODY_CAP.low };
  if (cores <= 4) return { tier: 2, bodies: BODY_CAP.mid };
  return { tier: 3, bodies: BODY_CAP.high };
}

const plural = (n) => `${n} ${n === 1 ? 'marble' : 'marbles'}`;

/** Runs `fn` once Home's load sequence is over and the browser is idle. Returns a cancel. */
function whenIdle(fn) {
  let cancelled = false;
  let id = null;
  afterIntro.then(() => {
    if (cancelled) return;
    id = window.requestIdleCallback ? window.requestIdleCallback(fn, { timeout: 900 }) : setTimeout(fn, 150);
  });
  return () => {
    cancelled = true;
    if (id !== null) (window.cancelIdleCallback || clearTimeout)(id);
  };
}

/** counts: lifetime marbles per group. intro: Home's first load of the visit (marbles pour in). */
export function HeroJar({ counts, intro = false, className = '' }) {
  const { reduceMotion, dark } = useUi();
  const total = groupTotal(counts);
  const [quality] = useState(startQuality);
  const key = Object.values(counts).join(',');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const jar = useMemo(() => heroMarbles(counts, quality.bodies), [key, quality.bodies]);

  // 'wait' (picture) -> 'loading' (scene code arriving) -> 'ready' (3D drawn) | 'still' (picture for good)
  const [phase, setPhase] = useState(reduceMotion ? 'still' : 'wait');
  const [Scene, setScene] = useState(null);
  // On the first Home the newest marbles pour in: the picture leaves them out until the 3D jar is
  // up, or shows them after 5 s if it isn't (then the 3D jar starts with them settled).
  const [pour, setPour] = useState(() => intro && !reduceMotion && jar.n > jar.bed);
  const wrapRef = useRef(null);
  const apiRef = useRef(null);

  useEffect(() => {
    if (reduceMotion) return undefined;
    let cancelled = false;
    const cancelIdle = whenIdle(() => {
      if (!webglCapable()) {
        setPhase('still');
        return;
      }
      setPhase('loading');
      loadScene().then(
        (mod) => !cancelled && setScene(() => mod.JarScene),
        () => !cancelled && setPhase('still'), // offline before the code was cached: the picture stays
      );
    });
    return () => {
      cancelled = true;
      cancelIdle();
    };
  }, [reduceMotion]);

  useEffect(() => {
    if (!pour || phase === 'ready') return undefined;
    if (phase === 'still') {
      setPour(false);
      return undefined;
    }
    const t = setTimeout(() => setPour(false), 5000);
    return () => clearTimeout(t);
  }, [pour, phase]);

  // Pause the scene when it is scrolled away or the tab is hidden.
  useEffect(() => {
    if (!Scene) return undefined;
    const state = { offscreen: false, hidden: document.hidden };
    const apply = () => apiRef.current?.setPaused(state.offscreen || state.hidden);
    const io = new IntersectionObserver(([e]) => {
      state.offscreen = !e.isIntersecting;
      apply();
    });
    io.observe(wrapRef.current);
    const onVis = () => {
      state.hidden = document.hidden;
      apply();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [Scene]);

  if (reduceMotion) {
    return <JarPoster ids={jar.ids} slots={jar.slots} label={`Marble jar with ${plural(total)}`} className={`aspect-[5/6] w-full ${className}`} />;
  }

  const ready = phase === 'ready';
  const onPointer = (e) => {
    if (e.pointerType === 'touch' && e.type === 'pointermove' && !e.isPrimary) return;
    const r = wrapRef.current.getBoundingClientRect();
    apiRef.current?.pointer(((e.clientX - r.left) / r.width) * 2 - 1, -(((e.clientY - r.top) / r.height) * 2 - 1));
  };
  const shake = () => {
    if (ready) apiRef.current?.shake();
    wrapRef.current?.animate?.(
      [{ transform: 'rotate(0deg)' }, { transform: 'rotate(-2deg)' }, { transform: 'rotate(1.5deg)' }, { transform: 'rotate(-0.6deg)' }, { transform: 'rotate(0deg)' }],
      { duration: 480, easing: 'cubic-bezier(0.65, 0, 0.35, 1)' },
    );
  };

  return (
    <div
      ref={wrapRef}
      data-jar={ready ? 'physics' : 'static'}
      data-marbles={jar.n}
      className={`relative aspect-[5/6] w-full ${className}`}
      style={{ transformOrigin: '50% 88%' }}
      onPointerMove={onPointer}
      onPointerDown={onPointer}
      onPointerLeave={() => apiRef.current?.pointer(null)}
    >
      <JarPoster
        ids={jar.ids}
        slots={jar.slots}
        upTo={pour ? jar.bed : jar.n}
        className="pointer-events-none absolute inset-0 h-full w-full transition-opacity duration-[320ms] ease-[var(--ease-out)]"
        style={{ opacity: ready ? 0 : 1 }}
      />
      {Scene && phase !== 'still' && (
        // The top 12% fades out, so poured marbles appear from the air instead of a cut edge.
        <div
          className="pointer-events-none absolute inset-0 transition-opacity duration-[320ms] ease-[var(--ease-out)] [mask-image:linear-gradient(to_bottom,transparent,black_12%)]"
          style={{ opacity: ready ? 1 : 0 }}
        >
          <Scene
            jar={jar}
            drop={pour}
            dark={dark}
            quality={quality}
            apiRef={apiRef}
            onReady={() => setPhase('ready')}
            onFallback={() => setPhase('still')}
          />
        </div>
      )}
      <button
        type="button"
        onClick={shake}
        aria-label={`Shake the marble jar (${plural(total)})`}
        data-cursor="Shake"
        className="absolute inset-[6%_10%_2%] rounded-stage"
      />
    </div>
  );
}
