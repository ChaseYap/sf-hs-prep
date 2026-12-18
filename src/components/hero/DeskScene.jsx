// The hero's live scene (engine from interactive-3d-hero's PhysicsScene, content for Ninth).
// Loaded lazily by HeroStage, only where the live scene is allowed.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import {
  BallCollider,
  ConvexHullCollider,
  CuboidCollider,
  CylinderCollider,
  Physics,
  RigidBody,
  RoundCuboidCollider,
  interactionGroups,
  useBeforePhysicsStep,
} from '@react-three/rapier';
// drei by deep path: its index pulls in far more than these three (video, text, controls).
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor.js';
import { AdaptiveDpr } from '@react-three/drei/core/AdaptiveDpr.js';
import { AdaptiveEvents } from '@react-three/drei/core/AdaptiveEvents.js';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { SHAPES, buildShape, extentOf, pencilHull } from './deskObjects.js';
import { linkOfKind } from './deskLinks.js';
import { devHudEnabled } from '../../lib/devFlags.js';

/* ------------------------------------------------------------------ */
/* Quality tiers. Degrade in order: resolution, then shadows, then     */
/* body count. Recover one step at a time, and only after a calm spell. */
/* ------------------------------------------------------------------ */
const TIERS = [
  { perf: 1, shadows: true, bodies: 1 },
  { perf: 0.8, shadows: true, bodies: 1 },
  { perf: 0.6, shadows: true, bodies: 1 },
  { perf: 0.6, shadows: false, bodies: 1 },
  { perf: 0.6, shadows: false, bodies: 0.5 },
];
const RECOVER_AFTER_MS = 8000;

const DESKTOP_BODIES = 24;
/* Pieces are drawn larger on the wide desktop stage, where the camera sits further back, so the */
/* pencil points, bubbles and ruled lines still read.                                            */
const DESKTOP_SIZE = 1.25;
const SETTLE_ASSIST_MS = 7000;
const MOBILE_BODIES = 12;

/* The timer, the chart and the answer sheet are their screen's only piece: they drop last, so they */
/* land on top, toward the front, and never switch off, so the key under the stage always has     */
/* something to point at.                                                                         */
const FEATURED_KINDS = new Set(['timer', 'chart', 'sheet']);
/* Flat ones among them lie toward the front like the rest (the sheet). */
/* The chart only reads as a chart standing up with its bars side by side, so it falls nearly     */
/* upright and turned no more than about 20 degrees from the camera.                              */
const UPRIGHT = new Set(['chart']);
const ON_TOP = new Set(['sheet']);
/* Each featured piece falls in its own lane across the front (a fraction of the half-width), so  */
/* none lands on another. The drop is the same every time, so the lanes were picked by looking.   */
const LANES = {
  wide: { sheet: -0.62, timer: 0.08, chart: 0.66 },
  narrow: { sheet: -0.7, timer: 0.79, chart: 0.1 },
};

/* The drop order. Phones take the first MOBILE_BODIES, so that slice holds one of everything. */
/* Cobalt is kept for one pencil and one index card, plus the timer's sand and the chart's top bar. */
const SEQUENCE = [
  ['book', 'dark'],
  ['pencil', 'dark'],
  ['card', 'light'],
  ['timer', 'dark'],
  ['eraser', 'light'],
  ['pencil', 'accent'],
  ['chart', 'light'],
  ['sheet', 'light'],
  ['pencil', 'light'],
  ['card', 'mid'],
  ['eraser', 'dark'],
  ['book', 'mid'],
  ['pencil', 'mid'],
  ['card', 'light'],
  ['book', 'light'],
  ['eraser', 'light'],
  ['pencil', 'dark'],
  ['card', 'accent'],
  ['book', 'dark'],
  ['pencil', 'light'],
  ['eraser', 'mid'],
  ['card', 'dark'],
  ['pencil', 'dark'],
  ['book', 'mid'],
];

/* Moving the mouse pushes; resting it on a piece names that piece's screen. The pointer counts  */
/* as resting once it has stayed within MOVE_PX for INSPECT_MS. While it rests, the pushing ball */
/* sinks under the floor and the pull stops, so the piece under it stays put to be read and      */
/* clicked.                                                                                      */
const INSPECT_MS = 180;
const MOVE_PX = 6;
/* Per-step velocity factor near a resting pointer (0.85^15 is about 0.09). */
const HOLD_DAMP = 0.85;
/* The pushing ball eases toward the mouse (this share of the gap per step) and never moves more  */
/* than PUSH_STEP per step (about 6 units a second), so a fast flick nudges the pieces instead of */
/* flinging them.                                                                                */
const PUSH_EASE = 0.2;
const PUSH_STEP = 0.1;
/* Height the pushing ball (radius PUSH_R) rides at: its bottom just touches the floor, so it      */
/* reaches the flat cards and the answer sheet (lower than the lab kit's 0.55) without wedging     */
/* under them and scooping them up.                                                                */
const PUSH_R = 0.5;
const PUSH_Y = PUSH_R;
/* The pusher is a heavy dynamic ball driven by velocity, not the lab kit's kinematic one. A       */
/* kinematic ball has infinite mass: a piece pinned between it and a wall gets crushed, and the    */
/* solver throws it out through the floor (a 658 u/s workbook in scripts/desk3d.mjs). A heavy      */
/* ball shoves the same, but a pinned piece stops it. It collides with the pieces only, never the  */
/* tray, so it can still sink under the floor while the pointer rests.                             */
const PUSH_DENSITY = 40; // about 20 in mass, some 90 workbooks
// Pieces keep the default groups (in every group), so they meet both the pusher and the tray.
const PUSHER = interactionGroups(1, [0]);
const TRAY = interactionGroups(2, [0]);
const STEP_S = 1 / 60;
/* The ball keeps clear of the walls by its radius. */
const WALL_GAP = PUSH_R + 0.1;
/* Outline width in world units (about 3 px on the desktop stage). */
const OUTLINE = 0.045;

/** The mouse is over the stage and has not really moved for INSPECT_MS. */
const resting = (p) => p.active && performance.now() - p.movedAt > INSPECT_MS;

function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const isFeatured = (kind, tone) => tone === 'accent' || FEATURED_KINDS.has(kind);

function makeSpecs(n, halfW, size) {
  const rand = mulberry32(1609);
  const lane = LANES[halfW < 3 ? 'narrow' : 'wide'];
  // The one-of-a-kind pieces drop last, so they land on top of the pile instead of under it; the
  // accent pieces just before them.
  const picked = SEQUENCE.slice(0, n);
  const rank = ([kind, tone]) => (FEATURED_KINDS.has(kind) ? 2 : tone === 'accent' ? 1 : 0);
  const order = [0, 1, 2].flatMap((r) => picked.filter((p) => rank(p) === r));
  return order.map(([kind, tone], i) => {
    const featured = isFeatured(kind, tone);
    // Keep the whole object inside the tray whatever its spin, so nothing starts inside a wall
    // and gets thrown out of it.
    const ext = extentOf(kind, size);
    const xr = Math.max(0, halfW - ext - 0.15);
    const zr = Math.max(0, 1.55 - ext);
    const front = FEATURED_KINDS.has(kind) || ON_TOP.has(kind);
    return {
      kind,
      tone,
      size,
      key: `${kind}-${tone}-${size}`,
      // The lowest point starts at 4.4 or higher, above the top of the frame, so the first frames
      // show an empty floor while the still fades.
      spawn: [
        lane[kind] !== undefined ? lane[kind] * xr + (rand() - 0.5) * 0.2 : (rand() * 2 - 1) * xr,
        4.4 + ext + i * 0.36 * size + rand() * 0.3,
        // Featured pieces fall toward the front, nearer the camera, so the pile doesn't hide them.
        front ? (0.8 + rand() * 0.2) * zr : featured ? (0.45 + rand() * 0.55) * zr : (rand() * 2 - 1) * zr,
      ],
      rot: UPRIGHT.has(kind) ? [(rand() - 0.5) * 0.3, (rand() - 0.5) * 0.7, (rand() - 0.5) * 0.3] : [rand() * Math.PI, rand() * Math.PI, rand() * Math.PI],
      featured,
    };
  });
}

/* CSS colors (the tokens are OKLCH) as sRGB hex, through a 1 px canvas: three.js can't parse oklch. */
function cssToHex(value, fallback) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = fallback;
    ctx.fillStyle = value || fallback;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return fallback;
  }
}

/** The four tones from the page's tokens (styles/tokens.css), so the scene follows the brand and the theme. */
function readPalette() {
  const s = getComputedStyle(document.documentElement);
  const v = (name, fallback) => cssToHex(s.getPropertyValue(name).trim(), fallback);
  return {
    dark: v('--hero-dark', '#261b14'),
    mid: v('--hero-mid', '#86796f'),
    light: v('--hero-light', '#fcfaf6'),
    accent: v('--hero-accent', '#0057ba'),
  };
}

/* ------------------------------------------------------------------ */

export default function DeskScene({ stageRef, mobile, dark, dropKey, hold, onReady, onError, highlight, onPick }) {
  const [tier, setTier] = useState(0);
  const [visible, setVisible] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);
  const [pointerActive, setPointerActive] = useState(false);
  const [settled, setSettled] = useState(false);
  const lastChange = useRef(0);
  const pointer = useRef({
    active: false,
    target: new THREE.Vector3(0, -20, 0),
    ndc: new THREE.Vector2(2, 2),
    anchor: [0, 0],
    movedAt: 0,
  });
  // Read again when the theme changes: the tones are different in the dark theme.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const palette = useMemo(() => readPalette(), [dark]);

  // Pause when the hero scrolls away or the tab is hidden.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0 });
    io.observe(el);
    const onVis = () => setTabVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [stageRef]);

  // Pointer presence over the stage (position is handled inside the canvas).
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const enter = (e) => {
      if (e.pointerType === 'touch') return;
      const p = pointer.current;
      p.active = true;
      p.anchor = [e.clientX, e.clientY];
      p.movedAt = performance.now();
      setPointerActive(true);
      setSettled(false);
    };
    const leave = () => {
      pointer.current.active = false;
      setPointerActive(false);
    };
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
    };
  }, [stageRef]);

  // Drop again: wake everything. (Changes the loop mode once; not per-frame state.)
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (dropKey > 0) setSettled(false);
  }, [dropKey]);

  const frameloop = !visible || !tabVisible ? 'never' : pointerActive || !settled ? 'always' : 'demand';

  useEffect(() => {
    const el = stageRef.current;
    if (el) {
      el.dataset.frameloop = frameloop;
      el.dataset.tier = String(tier);
    }
  }, [frameloop, tier, stageRef]);

  const changeTier = (next, reason) => {
    setTier((prev) => {
      const clamped = Math.max(0, Math.min(TIERS.length - 1, next(prev)));
      if (prev === clamped) return prev;
      lastChange.current = performance.now();
      (window.__heroQuality ??= []).push({ tier: clamped, at: Math.round(performance.now()), reason });
      return clamped;
    });
  };

  // Device pixel ratio, capped at 2. The Canvas dpr prop follows the tier so that R3F (which
  // re-applies the prop on every render) agrees with AdaptiveDpr.
  const [baseDpr] = useState(() => Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
  const dpr = +(baseDpr * TIERS[tier].perf).toFixed(2);

  const bodyCount = Math.round((mobile ? MOBILE_BODIES : DESKTOP_BODIES) * TIERS[tier].bodies);
  const halfW = mobile ? 2.3 : 4.3;

  return (
    <Canvas
      frameloop={frameloop}
      dpr={dpr}
      shadows="percentage"
      camera={{ position: [0, 6, 12], fov: 28, near: 0.1, far: 80 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'high-performance' }}
      performance={{ min: 0.6, max: 1 }}
      style={{ position: 'absolute', inset: 0, touchAction: 'pan-y' }}
      aria-hidden="true"
    >
      {/* Only judge frame rate while frames are requested every vsync; in demand or paused mode */}
      {/* the gaps between frames are not slowness.                                              */}
      {frameloop === 'always' && (
        <PerformanceMonitor
          onDecline={() => changeTier((t) => t + 1, 'decline')}
          onIncline={() => {
            if (performance.now() - lastChange.current > RECOVER_AFTER_MS) changeTier((t) => t - 1, 'incline');
          }}
        />
      )}
      <QualityApplier perf={TIERS[tier].perf} />
      <AdaptiveDpr />
      <AdaptiveEvents />
      <CameraRig halfW={halfW} />
      <FirstFrame onReady={onReady} />

      <hemisphereLight args={['#ffffff', palette.light, dark ? 0.95 : 1.15]} />
      <directionalLight
        position={[4, 10, 6]}
        intensity={dark ? 1.5 : 1.7}
        castShadow={TIERS[tier].shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-7}
        shadow-camera-right={7}
        shadow-camera-top={7}
        shadow-camera-bottom={-7}
        shadow-camera-near={1}
        shadow-camera-far={30}
        shadow-radius={5}
        shadow-bias={-0.0004}
      />

      <Physics gravity={[0, -12, 0]} timeStep={1 / 60} interpolate paused={frameloop === 'never' || hold}>
        <Tray halfW={halfW} />
        <PointerBody pointer={pointer} stageRef={stageRef} halfW={halfW} />
        <Bodies
          count={bodyCount}
          max={mobile ? MOBILE_BODIES : DESKTOP_BODIES}
          size={mobile ? 1 : DESKTOP_SIZE}
          halfW={halfW}
          palette={palette}
          pointer={pointer}
          pointerActive={pointerActive}
          stageRef={stageRef}
          dropKey={dropKey}
          highlight={highlight}
          onPick={onPick}
          onSettled={() => setSettled(true)}
          onError={onError}
        />
      </Physics>

      <ShadowFloor hold={hold} opacity={dark ? 0.12 : 0.16} />
    </Canvas>
  );
}

/* Push the tier's resolution scale into R3F's performance state, which AdaptiveDpr turns into */
/* the device pixel ratio (capped at 2).                                                       */
function QualityApplier({ perf }) {
  const set = useThree((s) => s.set);
  useEffect(() => {
    set((state) => ({ performance: { ...state.performance, current: perf } }));
  }, [perf, set]);
  return null;
}

/* The floor's shadows start at nothing and come in as the bodies fall, so a half-faded frame */
/* never shows the still's pile with loose shadows on top of it.                              */
function ShadowFloor({ hold, opacity }) {
  const material = useRef(null);
  const releasedAt = useRef(null);
  useFrame((state) => {
    const m = material.current;
    if (!m || releasedAt.current === -1) return;
    if (hold) return;
    if (releasedAt.current === null) releasedAt.current = state.clock.elapsedTime;
    const k = THREE.MathUtils.smoothstep(state.clock.elapsedTime - releasedAt.current, 0.15, 0.6);
    m.opacity = opacity * k;
    if (k >= 1) releasedAt.current = -1;
  });
  useEffect(() => {
    if (material.current && releasedAt.current === -1) material.current.opacity = opacity;
  }, [opacity]);
  return (
    <mesh rotation-x={-Math.PI / 2} position={[0, 0.001, 0]} receiveShadow>
      <planeGeometry args={[40, 40]} />
      <shadowMaterial ref={material} opacity={0} />
    </mesh>
  );
}

function FirstFrame({ onReady }) {
  const done = useRef(false);
  useFrame((state) => {
    if (done.current) return;
    done.current = true;
    // Compile every material now, while the still covers the stage, so a slow device doesn't
    // stall mid-drop when the bodies fall into view.
    state.gl.compile(state.scene, state.camera);
    requestAnimationFrame(onReady);
  });
  return null;
}

/* Frame the tray whatever the stage's shape. */
function CameraRig({ halfW }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  useEffect(() => {
    const aspect = size.width / Math.max(size.height, 1);
    const vfov = THREE.MathUtils.degToRad(camera.fov);
    const hfov = 2 * Math.atan(Math.tan(vfov / 2) * aspect);
    const t = Math.tan(hfov / 2);
    // Fit the tray at its centre line and at its front corners (about 1.5 units nearer the
    // camera, so they look wider). The margin keeps a long pencil in frame in a front corner.
    const dist = Math.max((halfW + 0.45) / t, (halfW + 0.25) / t + 1.5, 7.5);
    // Steeper than the lab kit's 0.66: desk pieces are flat (books, cards, the answer sheet), and
    // seen from higher up their faces read and the pile fills more of the stage.
    const dir = new THREE.Vector3(0, 1.15, 1).normalize();
    camera.position.copy(dir.multiplyScalar(dist));
    camera.lookAt(0, 0.05, 0);
    camera.updateProjectionMatrix();
    invalidate();
  }, [camera, size, halfW, invalidate]);
  return null;
}

/* Floor and invisible walls. */
function Tray({ halfW }) {
  const depth = 1.7;
  return (
    <RigidBody type="fixed" colliders={false} friction={0.8}>
      <CuboidCollider args={[20, 0.5, 20]} position={[0, -0.5, 0]} collisionGroups={TRAY} />
      <CuboidCollider args={[0.25, 6, depth + 0.5]} position={[-halfW - 0.25, 6, 0]} collisionGroups={TRAY} />
      <CuboidCollider args={[0.25, 6, depth + 0.5]} position={[halfW + 0.25, 6, 0]} collisionGroups={TRAY} />
      <CuboidCollider args={[halfW + 0.5, 6, 0.25]} position={[0, 6, -depth - 0.25]} collisionGroups={TRAY} />
      <CuboidCollider args={[halfW + 0.5, 6, 0.25]} position={[0, 6, depth + 0.25]} collisionGroups={TRAY} />
    </RigidBody>
  );
}

/* A heavy ball that follows the pointer across the floor and shoves (see PUSH_DENSITY). */
function PointerBody({ pointer, stageRef, halfW }) {
  const body = useRef(null);
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const pos = useRef(new THREE.Vector3(0, -20, 0));
  const park = useRef(new THREE.Vector3());
  const step = useRef(new THREE.Vector3());
  const parked = useRef(true);

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -PUSH_Y);
    const ndc = new THREE.Vector2();
    const hit = new THREE.Vector3();
    const onMove = (e) => {
      if (e.pointerType === 'touch') return;
      const p = pointer.current;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      p.ndc.copy(ndc);
      if (Math.hypot(e.clientX - p.anchor[0], e.clientY - p.anchor[1]) > MOVE_PX) {
        p.anchor = [e.clientX, e.clientY];
        p.movedAt = performance.now();
      }
      ray.setFromCamera(ndc, camera);
      if (ray.ray.intersectPlane(plane, hit)) {
        hit.x = THREE.MathUtils.clamp(hit.x, -(halfW - WALL_GAP), halfW - WALL_GAP);
        hit.z = THREE.MathUtils.clamp(hit.z, -(1.7 - WALL_GAP), 1.7 - WALL_GAP);
        pointer.current.target.copy(hit);
      }
    };
    el.addEventListener('pointermove', onMove, { passive: true });
    return () => el.removeEventListener('pointermove', onMove);
  }, [stageRef, camera, gl, pointer, halfW]);

  // Each step the ball is given the velocity that covers the lab kit's eased, capped step from
  // where it actually is: PUSH_EASE of the gap, at most PUSH_STEP. Blocked, it simply stays.
  useBeforePhysicsStep(() => {
    const b = body.current;
    if (!b) return;
    const p = pointer.current;
    const t = b.translation();
    pos.current.set(t.x, t.y, t.z);
    if (p.active && !resting(p)) {
      if (parked.current) {
        // Arrive from under the floor at the pointer, never inside a piece.
        parked.current = false;
        b.setTranslation({ x: p.target.x, y: -1.2, z: p.target.z }, true);
        pos.current.set(p.target.x, -1.2, p.target.z);
      }
      step.current.subVectors(p.target, pos.current).multiplyScalar(PUSH_EASE);
      if (step.current.length() > PUSH_STEP) step.current.setLength(PUSH_STEP);
    } else if (p.active) {
      // Resting: sink below the floor where it is, and rise again from there when it moves on.
      park.current.set(pos.current.x, -1.2, pos.current.z);
      step.current.subVectors(park.current, pos.current).multiplyScalar(0.35);
    } else {
      if (!parked.current) {
        parked.current = true;
        b.setTranslation({ x: 0, y: -20, z: 0 }, false);
      }
      b.setLinvel({ x: 0, y: 0, z: 0 }, false);
      return;
    }
    step.current.divideScalar(STEP_S);
    b.setLinvel({ x: step.current.x, y: step.current.y, z: step.current.z }, true);
  });

  return (
    <RigidBody
      ref={body}
      type="dynamic"
      colliders={false}
      position={[0, -20, 0]}
      gravityScale={0}
      enabledRotations={[false, false, false]}
      linearDamping={0}
      canSleep={false}
    >
      <BallCollider args={[PUSH_R]} density={PUSH_DENSITY} collisionGroups={PUSHER} friction={0.2} restitution={0} />
    </RigidBody>
  );
}

/* The falling pieces. */
function Bodies({ count, max, size, halfW, palette, pointer, pointerActive, stageRef, dropKey, highlight, onPick, onSettled, onError }) {
  // Built once for the device's full set. A lower quality tier switches pieces off rather than
  // removing them: taking bodies out of a running Rapier world can make its WebAssembly panic.
  // The list never changes, so a body never changes shape mid-scene, and the featured pieces
  // always stay.
  const specs = useMemo(() => makeSpecs(max, halfW, size), [max, halfW, size]);
  const featured = specs.filter((s) => s.featured).length;
  const keep = count - featured;
  const shown = (s, i) => s.featured || i < keep;
  const refs = useRef([]);
  // One matte material for everything; color comes from the geometry.
  const material = useMemo(() => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }), []);
  const geometries = useMemo(() => {
    const map = new Map();
    for (const s of specs) if (!map.has(s.key)) map.set(s.key, buildShape(s.kind, s.tone, palette, s.size));
    return map;
  }, [specs, palette]);
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries]);
  useEffect(() => () => material.dispose(), [material]);
  const frame = useRef(0);
  const reported = useRef(false);
  // Time of the last drop or push, for the settle assist below.
  const stirredAt = useRef(0);

  /* Naming pieces: an accent outline (the back faces, pushed out along their normals) on the   */
  /* piece under a resting mouse or a tap, or on every piece of the screen hovered in the key.  */
  const camera = useThree((s) => s.camera);
  const gl = useThree((s) => s.gl);
  const invalidate = useThree((s) => s.invalidate);
  // The phone frame shows the pile smaller, so its outline is drawn thicker to read at about the same 2-3 px.
  const outlineWidth = halfW < 3 ? OUTLINE * 1.6 : OUTLINE;
  const outlineMaterial = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ color: palette.accent, side: THREE.BackSide });
    m.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>\n  transformed += normalize(normal) * ${outlineWidth.toFixed(3)};`,
      );
    };
    // Different widths compile to different programs.
    m.customProgramCacheKey = () => `outline-${outlineWidth}`;
    return m;
  }, [palette, outlineWidth]);
  useEffect(() => () => outlineMaterial.dispose(), [outlineMaterial]);
  // Compile it now, with the rest, so the first outline doesn't stall a frame.
  useEffect(() => {
    const first = geometries.values().next().value;
    if (!first) return;
    const s = new THREE.Scene();
    s.add(new THREE.Mesh(first, outlineMaterial));
    gl.compile(s, camera);
  }, [gl, camera, geometries, outlineMaterial]);
  const meshRefs = useRef([]);
  const outlineRefs = useRef([]);
  const hovered = useRef(-1);
  const tapped = useRef(-1);
  const [ray] = useState(() => new THREE.Raycaster());
  // Read inside handlers and the frame loop, which outlive a render.
  const live = useRef({ keep, highlight, onPick });
  useEffect(() => {
    live.current = { keep, highlight, onPick };
  });

  // Developer builds and ?dev=1 only: the test scripts read the bodies through this.
  useEffect(() => {
    if (!devHudEnabled()) return undefined;
    // Each body: its kind, position, speed, state, and where its centre is on screen (client px).
    const v = new THREE.Vector3();
    window.__heroDesk = () => {
      const rect = gl.domElement.getBoundingClientRect();
      return refs.current.map((b, i) => {
        if (!b) return null;
        const t = b.translation();
        v.set(t.x, t.y, t.z).project(camera);
        return {
          kind: specs[i].kind,
          tone: specs[i].tone,
          ...t,
          speed: Math.hypot(...Object.values(b.linvel())),
          sleeping: b.isSleeping(),
          on: b.isEnabled(),
          sx: rect.left + ((v.x + 1) / 2) * rect.width,
          sy: rect.top + ((1 - v.y) / 2) * rect.height,
        };
      });
    };
    return () => delete window.__heroDesk;
  }, [specs, camera, gl]);

  const isShown = (i) => specs[i].featured || i < live.current.keep;
  const pickAt = (ndc) => {
    ray.setFromCamera(ndc, camera);
    const list = [];
    meshRefs.current.forEach((m, i) => {
      if (m && isShown(i)) list.push(m);
    });
    const hit = ray.intersectObjects(list, false)[0];
    return hit ? meshRefs.current.indexOf(hit.object) : -1;
  };
  const pickOf = (i) => (i < 0 ? null : { mode: linkOfKind(specs[i].kind).mode, kind: specs[i].kind });
  const applyOutlines = () => {
    const hl = live.current.highlight;
    outlineRefs.current.forEach((o, i) => {
      if (!o) return;
      o.visible = isShown(i) && (i === hovered.current || i === tapped.current || (hl !== null && linkOfKind(specs[i].kind).mode === hl));
    });
    invalidate();
  };

  useEffect(() => {
    applyOutlines();
    // applyOutlines reads the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [highlight, keep]);

  // The mouse left the stage: nothing is under it any more.
  useEffect(() => {
    if (pointerActive || hovered.current < 0) return;
    hovered.current = -1;
    applyOutlines();
    live.current.onPick(null, 'hover');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pointerActive]);

  // A click opens the piece's screen; a tap names it first (there is no hover on touch), and a
  // tap on the floor clears that.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const ndc = new THREE.Vector2();
    const onClick = (e) => {
      if (e.target instanceof Element && e.target.closest('a, button')) return;
      const rect = gl.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
      const i = pickAt(ndc);
      const type = e.pointerType;
      const touch = type ? type === 'touch' : window.matchMedia('(hover: none)').matches;
      if (touch) {
        tapped.current = i;
        applyOutlines();
        live.current.onPick(pickOf(i), 'tap');
      } else {
        const named = resting(pointer.current) && hovered.current >= 0 ? hovered.current : i;
        if (named >= 0) live.current.onPick(pickOf(named), 'click');
      }
    };
    el.addEventListener('click', onClick);
    return () => el.removeEventListener('click', onClick);
    // pickAt, pickOf and applyOutlines read the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stageRef, gl, camera]);

  // Gentle pull toward the pointer, applied per fixed physics step. While the pointer rests there
  // is no pull, and anything near it that was just shoved is slowed to a stop within about
  // 0.25 s, so the piece being read holds still and a click lands on it.
  useBeforePhysicsStep(() => {
    const p = pointer.current;
    if (!p.active) return;
    const still = resting(p);
    for (let i = 0; i < specs.length; i++) {
      const b = refs.current[i];
      if (!b || !b.isEnabled()) continue;
      const t = b.translation();
      const dx = p.target.x - t.x;
      const dz = p.target.z - t.z;
      const d = Math.hypot(dx, dz);
      if (still) {
        if (d < 2.2 && !b.isSleeping()) {
          const v = b.linvel();
          const w = b.angvel();
          b.setLinvel({ x: v.x * HOLD_DAMP, y: v.y, z: v.z * HOLD_DAMP }, false);
          b.setAngvel({ x: w.x * HOLD_DAMP, y: w.y * HOLD_DAMP, z: w.z * HOLD_DAMP }, false);
        }
        continue;
      }
      if (d < 0.7 || d > 3.2) continue;
      const k = 0.012 * b.mass() * (1 - d / 3.2);
      b.applyImpulse({ x: (dx / d) * k, y: 0, z: (dz / d) * k }, true);
    }
  });

  // One rest check: settle assist, then report when everything sleeps.
  const checkRest = () => {
    const now = performance.now();
    if (stirredAt.current === 0) stirredAt.current = now;
    if (pointer.current.active) {
      stirredAt.current = now;
      reported.current = false;
      return;
    }
    // Settle assist: well after a drop or push, anything still only creeping (a piece leaning on
    // another can slide by hair-widths for ever) is put to sleep, so the scene always comes to rest.
    if (now - stirredAt.current > SETTLE_ASSIST_MS) {
      for (let i = 0; i < specs.length; i++) {
        const b = refs.current[i];
        if (!b || !b.isEnabled() || b.isSleeping()) continue;
        const v = b.linvel();
        const w = b.angvel();
        if (Math.hypot(v.x, v.y, v.z) < 0.25 && Math.hypot(w.x, w.y, w.z) < 0.6) b.sleep();
      }
    }
    let asleep = true;
    for (let i = 0; i < specs.length; i++) {
      const b = refs.current[i];
      if (b && b.isEnabled() && !b.isSleeping()) {
        asleep = false;
        break;
      }
    }
    if (asleep && !reported.current) {
      reported.current = true;
      onSettled();
    } else if (!asleep) {
      reported.current = false;
    }
  };

  // Report once everything has gone to sleep, so the loop can idle. If the physics engine has
  // failed, every call into it throws: hand over to the still instead of erroring on every frame.
  useFrame(() => {
    frame.current++;
    // Resting mouse: name what is under it (every other frame is plenty). What it named stays
    // named until the mouse moves on; a click then opens what the tag says.
    const p = pointer.current;
    const rest = resting(p);
    const held = rest && hovered.current >= 0 && isShown(hovered.current);
    if (p.active && !held && frame.current % 2 === 0) {
      const i = rest ? pickAt(p.ndc) : -1;
      if (i !== hovered.current) {
        hovered.current = i;
        applyOutlines();
        live.current.onPick(pickOf(i), 'hover');
      }
    }
    if (frame.current % 15 !== 0) return;
    try {
      checkRest();
    } catch {
      onError();
    }
  });

  // Switch pieces off and on with the quality tier. One coming back drops in from above the frame.
  useEffect(() => {
    refs.current.forEach((b, i) => {
      if (!b) return;
      const on = specs[i].featured || i < keep;
      if (b.isEnabled() === on) return;
      if (on) {
        const s = specs[i];
        b.setTranslation({ x: s.spawn[0], y: s.spawn[1], z: s.spawn[2] }, true);
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
      b.setEnabled(on);
    });
  }, [keep, specs]);

  // Drop again.
  useEffect(() => {
    if (dropKey === 0) return;
    reported.current = false;
    stirredAt.current = performance.now();
    if (tapped.current >= 0) {
      tapped.current = -1;
      applyOutlines();
    }
    refs.current.forEach((b, i) => {
      if (!b || !b.isEnabled()) return;
      const s = specs[i];
      b.setTranslation({ x: s.spawn[0], y: s.spawn[1], z: s.spawn[2] }, true);
      b.setLinvel({ x: 0, y: 0, z: 0 }, true);
      b.setAngvel({ x: (Math.random() - 0.5) * 2, y: 0, z: (Math.random() - 0.5) * 2 }, true);
    });
    // applyOutlines reads the latest values through refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dropKey, specs]);

  return (
    <>
      {specs.map((s, i) => (
        <RigidBody
          key={i}
          ref={(b) => {
            refs.current[i] = b;
          }}
          colliders={false}
          position={s.spawn}
          rotation={s.rot}
          // Weighty: drag and spin die away quickly and landings barely bounce.
          linearDamping={0.6}
          angularDamping={0.9}
          friction={0.7}
          restitution={0.12}
          // Thin pieces: stop them passing through things at speed.
          ccd={s.kind === 'card' || s.kind === 'sheet' || s.kind === 'pencil'}
          canSleep
        >
          <ShapeColliders spec={s} />
          <mesh
            ref={(m) => {
              meshRefs.current[i] = m;
            }}
            geometry={geometries.get(s.key)}
            material={material}
            visible={shown(s, i)}
            castShadow
            receiveShadow
          />
          <mesh
            ref={(m) => {
              outlineRefs.current[i] = m;
            }}
            geometry={geometries.get(s.key)}
            material={outlineMaterial}
            visible={false}
          />
        </RigidBody>
      ))}
    </>
  );
}

/* The pencil's hull points, per size (built from the mesh's own hexagon). */
const hulls = new Map();
const hullFor = (k) => {
  if (!hulls.has(k)) hulls.set(k, pencilHull(k));
  return hulls.get(k);
};

/* Colliders matched to each object's mesh (dimensions from deskObjects' SHAPES). Compounds of   */
/* boxes, cylinders and one convex hull; never trimeshes for moving bodies.                      */
function ShapeColliders({ spec }) {
  const k = spec.size;
  switch (spec.kind) {
    case 'pencil':
      return <ConvexHullCollider args={[hullFor(k)]} />;
    case 'eraser': {
      const e = SHAPES.eraser;
      const r = 0.04;
      return <RoundCuboidCollider args={[(e.hx - r) * k, (e.hy + 0.006 - r) * k, (e.hz + 0.006 - r) * k, r * k]} />;
    }
    case 'timer': {
      const t = SHAPES.timer;
      return <CylinderCollider args={[(t.plateY + t.plateH / 2) * k, t.plateR * k]} />;
    }
    case 'card': {
      const c = SHAPES.card;
      return <CuboidCollider args={[c.hx * k, c.hy * k, c.hz * k]} />;
    }
    case 'sheet': {
      const s = SHAPES.sheet;
      return <CuboidCollider args={[s.hx * k, (s.hy + 0.002) * k, s.hz * k]} />;
    }
    case 'book': {
      const b = SHAPES.book;
      const r = 0.012;
      return <RoundCuboidCollider args={[(b.hx - r) * k, (b.hy - r) * k, (b.hz - r) * k, r * k]} />;
    }
    case 'chart': {
      const c = SHAPES.chart;
      return (
        <>
          {/* A weighted base (like a desk toy): the low centre of mass lets it land upright. */}
          <CuboidCollider args={[c.hx * k, c.baseHy * k, c.hz * k]} density={6} />
          {c.bars.map((h, i) => (
            <CuboidCollider key={i} args={[c.barHx * k, (h / 2) * k, c.barHz * k]} position={[c.barX[i] * k, (c.baseHy + h / 2) * k, 0]} density={0.4} />
          ))}
        </>
      );
    }
    default:
      return null;
  }
}
