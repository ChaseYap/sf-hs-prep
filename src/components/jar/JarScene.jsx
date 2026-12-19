// The marble jar's live scene, beside Practice (JarStage loads it lazily, only where live 3D is
// allowed). A glass mason jar that stands open while she practices, its cap lying beside it.
// Every right answer drops a marble from the top of the window into the jar's mouth. Hovering
// (or a sideways drag on touch) stirs the marbles. A click screws the cap on; then dragging turns
// the jar over while the marbles tumble and clink, and a click (or a few quiet seconds) opens it.
//
// How it stays steady:
// - The physics (lib/jar/jarShape.js) runs in the jar's own frame at a fixed 60 Hz and the
//   drawing blends between the last two steps, so motion is smooth at any refresh rate. Turning
//   the jar turns gravity, never the walls, and an invisible ceiling at the rim is always there,
//   so no marble can leave, open or not.
// - The jar follows the pointer through a critically damped spring capped at MAX_SPIN.
// - Stirring never puts a solid in among the marbles: it nudges their speed, capped.
// - Frames are drawn only while something moves (frameloop "demand"); a jar at rest costs nothing.
//
// The falling marble is drawn by this same renderer (no second WebGL context): when a fall
// starts, the marble is rendered a dozen times as it turns, into a corner of this canvas, and
// copied to a small 2D canvas fixed over the page. That sprite falls with gravity and air drag
// (top speed FALL_TERMINAL) and hands over to the physics at the jar's mouth in the same frame,
// at the same speed and turn.
//
// Quality tiers scale it to the hardware: tier 0 is full resolution and real glass, tier 1 drops
// the resolution and renders the glass's refraction at 60 %, tier 2 is resolution 1 with a
// reflecting stand-in for the glass. A device starts at 0 or 1 from its cores and memory and
// steps down if frames run slow while the marbles move.
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import RAPIER from '@dimforge/rapier3d-compat';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { CAPACITY, G, JAR, JarSim, MARBLE_R, MOUTH_R } from '../../lib/jar/jarShape.js';
import { clink, metalTink, plink, sealClick, threadTick } from '../../lib/jar/clink.js';
import { jarStore, useJarStore } from '../../lib/jar/jarStore.js';
import { subjectIndex } from '../../lib/jar/subjects.js';
import { devHudEnabled } from '../../lib/devFlags.js';
import { tokenHex } from '../../lib/cssColor.js';
import {
  CAP_HIGH,
  CAP_LOW,
  CAP_R,
  DETAIL,
  OUTER_R,
  THREAD_PITCH,
  THREAD_TURNS,
  Y_BOTTOM,
  Y_TOP,
  buildJarGeometry,
  glassMaterial,
  lidMaterial,
  marbleLooks,
  marbleMaterial,
  marbleSeed,
  metalMaterial,
  shadowTexture,
  studioEnvironment,
} from './jarModel.js';

let rapierReady = null;
const loadRapier = () => (rapierReady ??= RAPIER.init().then(() => RAPIER));

const STEP = 1 / 60;
const TIERS = [
  { dpr: 2, transmissionScale: 1, env: 256 },
  { dpr: 1.5, transmissionScale: 0.6, env: 256 },
  { dpr: 1, transmissionScale: 1, env: 256 },
];
/** Frames slower than this (median of a busy spell) step the quality down: about 38 fps. */
const SLOW_FRAME = 1 / 38;
const JUDGE_FRAMES = 45;

/* Turning, only while the cap is on. Dragging across the whole stage turns the jar about 200 degrees. */
const DRAG_TURN = 1.12;
const MAX_SPIN = 7; // rad/s
const STIFF_DRAG = 140;
const STIFF_RETURN = 24; // slower and softer when it rights itself
/** After she lets go (or after "Turn over"), the jar waits this long, then rights itself. */
const HOLD_MS = 1600;
/** A press that travels less than this (CSS pixels) before it lifts is a click or a tap. */
const CLICK_SLOP = 6;
/** Within this of upright (radians), the jar counts as standing. */
const UPRIGHT = 0.02;

/* The cap. Screwing on: it lifts from beside the jar and swings over the mouth, drops onto the
   thread, turns THREAD_TURNS times clockwise (seen from above) down one pitch a turn, then snugs
   a last SNUG with a click while the jar gives a little with it. Unscrewing runs it back, faster,
   and sets the cap down with a soft tink. Phase lengths in ms. */
const CLOSE = { swing: 700, descend: 220, screw: 540, snug: 140 };
const CLOSE_MS = CLOSE.swing + CLOSE.descend + CLOSE.screw + CLOSE.snug;
const OPEN = { loosen: 110, unscrew: 450, lift: 140, swing: 520 };
const OPEN_MS = OPEN.loosen + OPEN.unscrew + OPEN.lift + OPEN.swing;
/** Sealed, standing and left alone this long, the jar opens again (unless it is full). */
const REOPEN_MS = 4000;
/** The 40th marble lands, then the jar seals itself after this. */
const AUTO_SEAL_MS = 700;
const ON_Y = JAR.yRim; // the cap's origin when it is on: its lid on the rim
const START_Y = ON_Y + THREAD_TURNS * THREAD_PITCH; // where the thread first catches
const ABOVE_Y = Y_TOP + 0.34; // clear of the rim while it swings over
/** Where the cap lies while the jar is open: flat, top up, in front and to the right, clear of the glass. */
const ASIDE = new THREE.Vector3(1.3, Y_BOTTOM - CAP_LOW + 0.003, 1.6);
const ASIDE_YAW = 0.6;
const TURN = THREAD_TURNS * Math.PI * 2;
const SNUG = THREE.MathUtils.degToRad(10);
const TILT = 0.16; // the cap leans into its swing
const TWIST = 0.035; // the jar's give as the cap snugs
/** Horizontal, across the cap's path: tilting about it leans the cap toward the jar. */
const SWING_AXIS = new THREE.Vector3(-ASIDE.z, 0, ASIDE.x).normalize();
const Y_AXIS = new THREE.Vector3(0, 1, 0);

/* Arrivals. Up to three new marbles fall from the top of the window, one after another; more at
   once (a finished test) drop in at the mouth SPAWN_GAP_MS apart, growing in over SPAWN_MS. */
const SPAWN_MS = 170;
const SPAWN_GAP_MS = 110;
const MOUTH_SPEED = 2.5;
const FALL_TERMINAL = 11; // units/s, the top speed in the air and so into the jar
const FALL_SPIN = 8; // rad/s
const FALL_FRAMES = 12;
const FALL_AXIS = new THREE.Vector3(1, 0, 0.4).normalize();
/** The mouth must be at least this far below the window's top for a marble to fall to it. */
const FALL_ROOM = 64;
const FALL_GAP_MS = 160;

/** A full jar lifts out of the frame and a fresh one comes down: SWAP_OUT_MS, then SWAP_IN_MS. */
const SWAP_OUT_MS = 420;
const SWAP_IN_MS = 560;
const SWAP_LIFT = 5.5;
/** The full jar seals: it swells by FULL_SWELL and settles back over FULL_MS. */
const FULL_MS = 520;
const FULL_SWELL = 0.03;

/* The camera. Open, it looks down a little more (to see into the mouth) and frames the jar with
   its cap; sealed, it frames the jar as it stands, close while upright or upside down and pulling
   back while it lies on its side, so no angle crops it. It backs off quickly and closes in gently
   (time constants in seconds). */
const ELEV_OPEN = THREE.MathUtils.degToRad(20);
const ELEV_SEALED = THREE.MathUtils.degToRad(9);
const FIT_MARGIN = 1.07;
const ZOOM_OUT_TAU = 0.05;
const ZOOM_IN_TAU = 0.35;
/** Room above the open mouth: to see a marble arrive and the cap swing over. */
const HEADROOM = 0.42;

/* Stirring: the pointer's line of sight through the jar, moving at the pointer's pace. */
const STIR_IDLE_MS = 80;
const STIR_EASE = 0.35;
const STIR_TEST_MS = 4000;

const LIGHT_DIR = new THREE.Vector3(3, 6, 4).normalize();
const IDENTITY = new THREE.Quaternion();

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const easeIn = (t) => t * t * t;
const easeOut = (t) => 1 - (1 - t) ** 3;
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
const lerp = (a, b, t) => a + (b - a) * t;

/** Points on a cylinder's two end rings, on a polygon that covers the circle. */
function ringPoints(r, y0, y1, cx = 0, cz = 0) {
  const n = 12;
  const k = r / Math.cos(Math.PI / n);
  const out = [];
  for (const y of [y0, y1]) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      out.push(new THREE.Vector3(cx + Math.cos(a) * k, y, cz + Math.sin(a) * k));
    }
  }
  return out;
}
const JAR_POINTS = ringPoints(OUTER_R, Y_BOTTOM, Y_TOP);
const OPEN_POINTS = [...JAR_POINTS, ...ringPoints(CAP_R, ASIDE.y + CAP_LOW, ASIDE.y + CAP_HIGH, ASIDE.x, ASIDE.z), new THREE.Vector3(0, Y_TOP + HEADROOM, 0)];

/**
 * How to frame `points` (the jar's frame, turned by q) from `elev` above the horizon, in a view
 * of this aspect and vertical field of view: `d`, the camera's distance from its target, and the
 * target (cx, ty, 0). With `center` the target centers the points; otherwise it stays on the
 * jar's axis, so a turning jar doesn't make the camera wander.
 */
const fp = new THREE.Vector3();
function fitView(points, q, elev, aspect, fovDeg, center, out) {
  const tanV = Math.tan(THREE.MathUtils.degToRad(fovDeg / 2));
  const tanH = tanV * aspect;
  const ce = Math.cos(elev);
  const se = Math.sin(elev);
  let cx = 0;
  let ty = -0.03;
  if (center) {
    let x0 = Infinity;
    let x1 = -Infinity;
    let u0 = Infinity;
    let u1 = -Infinity;
    for (const p of points) {
      fp.copy(p).applyQuaternion(q);
      const u = fp.y * ce - fp.z * se;
      x0 = Math.min(x0, fp.x);
      x1 = Math.max(x1, fp.x);
      u0 = Math.min(u0, u);
      u1 = Math.max(u1, u);
    }
    cx = (x0 + x1) / 2;
    ty = (u0 + u1) / 2 / ce;
  }
  let d = 0;
  for (const p of points) {
    fp.copy(p).applyQuaternion(q);
    const rx = fp.x - cx;
    const ry = fp.y - ty;
    const u = ry * ce - fp.z * se; // up the screen
    const f = ry * se + fp.z * ce; // toward the camera
    d = Math.max(d, f + (Math.abs(rx) * FIT_MARGIN) / tanH, f + (Math.abs(u) * FIT_MARGIN) / tanV);
  }
  out.d = d;
  out.cx = cx;
  out.ty = ty;
  return out;
}

/**
 * The cap's pose for the lid's state at `now`: position and turn (yaw) in the jar's frame, its
 * lean into a swing, the jar's own give (twist), and p, how sealed the view is (0 open, 1 sealed),
 * which moves the camera.
 */
function lidPose(lid, now, out) {
  out.x = 0;
  out.y = ON_Y;
  out.z = 0;
  out.yaw = 0;
  out.tilt = 0;
  out.twist = 0;
  const t = now - lid.t0;
  const top = TURN + SNUG;
  if (lid.state === 'open') {
    out.x = ASIDE.x;
    out.y = ASIDE.y;
    out.z = ASIDE.z;
    out.yaw = lid.yaw;
    out.p = 0;
  } else if (lid.state === 'sealed') {
    out.p = 1;
  } else if (lid.state === 'closing') {
    const { swing, descend, screw, snug } = CLOSE;
    if (t < swing) {
      // Up beside the jar first, then over: the rim stays clear (rise and slide overlap only up high).
      const u = t / swing;
      const up = easeInOut(clamp01(u / 0.6));
      const over = easeInOut(clamp01((u - 0.4) / 0.6));
      out.x = ASIDE.x * (1 - over);
      out.z = ASIDE.z * (1 - over);
      out.y = ASIDE.y + (ABOVE_Y - ASIDE.y) * up;
      out.tilt = TILT * Math.sin(Math.PI * over);
      out.yaw = lid.yaw + (top - lid.yaw) * over;
    } else if (t < swing + descend) {
      out.y = ABOVE_Y + (START_Y - ABOVE_Y) * easeInOut((t - swing) / descend);
      out.yaw = top;
    } else if (t < swing + descend + screw) {
      const u = easeInOut((t - swing - descend) / screw);
      out.yaw = top - TURN * u;
      out.y = START_Y + (ON_Y - START_Y) * u;
    } else {
      const u = clamp01((t - swing - descend - screw) / snug);
      out.yaw = SNUG * (1 - easeOut(u));
      out.twist = TWIST * Math.sin(Math.PI * u);
    }
    out.p = easeInOut(clamp01(t / CLOSE_MS));
  } else {
    const { loosen, unscrew, lift, swing } = OPEN;
    if (t < loosen) {
      const u = clamp01(t / loosen);
      out.yaw = SNUG * easeOut(u);
      out.twist = -TWIST * 0.6 * Math.sin(Math.PI * u);
    } else if (t < loosen + unscrew) {
      const u = easeInOut((t - loosen) / unscrew);
      out.yaw = SNUG + TURN * u;
      out.y = ON_Y + (START_Y - ON_Y) * u;
    } else if (t < loosen + unscrew + lift) {
      out.yaw = top;
      out.y = START_Y + (ABOVE_Y - START_Y) * easeOut((t - loosen - unscrew) / lift);
    } else {
      // Over and clear of the rim first, then down beside the jar.
      const u = clamp01((t - loosen - unscrew - lift) / swing);
      const over = easeInOut(clamp01(u / 0.6));
      const down = easeInOut(clamp01((u - 0.4) / 0.6));
      out.x = ASIDE.x * over;
      out.z = ASIDE.z * over;
      out.y = ABOVE_Y + (ASIDE.y - ABOVE_Y) * down;
      out.tilt = -TILT * Math.sin(Math.PI * over);
      out.yaw = top + 0.5 * over;
    }
    out.p = 1 - easeInOut(clamp01(t / OPEN_MS));
  }
  return out;
}

/** A uniformly random rotation (Shoemake). */
function randomQuat(q) {
  const u1 = Math.random();
  const u2 = Math.random() * Math.PI * 2;
  const u3 = Math.random() * Math.PI * 2;
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  return q.set(a * Math.sin(u2), a * Math.cos(u2), b * Math.sin(u3), b * Math.cos(u3));
}

/** The device's starting tier: 1 on phones and on four cores or 4 GB or less, else 0. */
function startTier(mobile) {
  const cores = navigator.hardwareConcurrency || 4;
  const memory = navigator.deviceMemory || 8;
  return mobile || cores <= 4 || memory <= 4 ? 1 : 0;
}

/** The scene's colors from the page's tokens, for the current theme. */
function readPalette(dark) {
  const c = (name, fallback) => new THREE.Color(tokenHex(name, fallback));
  const bg = c('--bg', dark ? '#17110d' : '#f8f4ec');
  const sky = c('--cobalt-light', '#7caef8');
  const white = new THREE.Color(1, 1, 1);
  return {
    bg,
    // Each subject's marble core (lib/jar/subjects.js; the key under the jar names them).
    subjects: {
      V: c('--marble-verbal', '#473a31'),
      Q: c('--marble-quantitative', '#7caef8'),
      R: c('--marble-reading', '#fcfaf6'),
      M: c('--marble-math', '#0057ba'),
      L: c('--marble-language', '#c9892b'),
    },
    // What clear glass shows through it: the page, faintly blue.
    body: bg.clone().lerp(sky, 0.14).multiplyScalar(dark ? 1.1 : 0.94),
    milk: c('--bone-1', '#f8f4ec').multiplyScalar(dark ? 0.8 : 0.97),
    caustic: new THREE.Color(1, 0.97, 0.9).multiplyScalar(dark ? 0.7 : 1),
    rim: dark ? c('--bone-3', '#ddd5ca').multiplyScalar(0.42) : new THREE.Color(0, 0, 0),
    tint: white.clone().lerp(sky, 0.05),
    edge: white.clone().lerp(sky, dark ? 0.62 : 0.55),
    metal: c('--bone-4', '#cbc3b8').lerp(white, 0.12),
    shadow: c('--espresso-5', '#17110d'),
  };
}

/** A critically damped rotation spring: q follows target, its spin capped at MAX_SPIN. */
class Rig {
  q = new THREE.Quaternion();
  target = new THREE.Quaternion();
  w = new THREE.Vector3();
  stiff = STIFF_DRAG;
  #e = new THREE.Quaternion();
  #inv = new THREE.Quaternion();
  #dq = new THREE.Quaternion();
  #axis = new THREE.Vector3();

  /** Advances by dt; returns whether it is still moving. */
  update(dt) {
    let moving = false;
    // Sub-steps keep the spring stable after a long frame.
    const n = Math.max(1, Math.ceil(dt / (1 / 120)));
    const h = dt / n;
    for (let i = 0; i < n; i++) {
      const e = this.#e.copy(this.target).multiply(this.#inv.copy(this.q).invert());
      if (e.w < 0) e.set(-e.x, -e.y, -e.z, -e.w);
      const s = Math.hypot(e.x, e.y, e.z);
      const angle = 2 * Math.atan2(s, e.w);
      const k = this.stiff;
      const c = 2 * Math.sqrt(k);
      if (s > 1e-7) this.#axis.set(e.x / s, e.y / s, e.z / s).multiplyScalar(k * angle);
      else this.#axis.set(0, 0, 0);
      this.w.addScaledVector(this.#axis.addScaledVector(this.w, -c), h);
      const spin = this.w.length();
      if (spin > MAX_SPIN) this.w.multiplyScalar(MAX_SPIN / spin);
      const sp = this.w.length();
      if (sp > 1e-6) {
        this.#dq.setFromAxisAngle(this.#axis.copy(this.w).divideScalar(sp), sp * h);
        this.q.premultiply(this.#dq).normalize();
      }
      moving = angle > 0.0015 || sp > 0.01;
    }
    if (!moving) {
      this.q.copy(this.target);
      this.w.set(0, 0, 0);
    }
    return moving;
  }

  /** How far from upright, in radians (0 upright, pi upside down). */
  tilt() {
    const { x, z } = this.q;
    return Math.acos(Math.max(-1, Math.min(1, 1 - 2 * (x * x + z * z))));
  }
}

/** The 2D canvas the falling marble is drawn on, fixed over the page and never in the way. */
function makeOverlay() {
  const c = document.createElement('canvas');
  c.setAttribute('aria-hidden', 'true');
  c.dataset.jarFall = '';
  Object.assign(c.style, { position: 'fixed', left: '0', top: '0', pointerEvents: 'none', zIndex: '30', visibility: 'hidden', willChange: 'transform' });
  document.body.appendChild(c);
  return c;
}

export default function JarScene({ stageRef, count, jarNo, subjects, mobile, dark, turnSeq, lidReq, stirSeq, onReady, onStatus, onError }) {
  const [autoTier, setTier] = useState(() => startTier(mobile));
  // The dev HUD can hold a tier for testing (null: the automatic one).
  const tierWant = useJarStore((s) => (devHudEnabled() ? s.tierWant : null));
  const tier = tierWant ?? autoTier;
  // React Three Fiber drops the WebGL context on purpose shortly after the scene unmounts; only a
  // loss while mounted is a failure.
  const gone = useRef(false);
  useEffect(() => {
    gone.current = false; // set again when Strict Mode mounts a second time
    return () => void (gone.current = true);
  }, []);
  const [dpr] = useState(() => Math.min(2, Math.max(1, window.devicePixelRatio || 1)));
  const tierDpr = Math.min(dpr, TIERS[tier].dpr);

  return (
    <Canvas
      frameloop="demand"
      dpr={tierDpr}
      camera={{ fov: 26, near: 0.1, far: 60, position: [0, 1, 12] }}
      gl={{ antialias: true, alpha: false, powerPreference: 'high-performance', stencil: false }}
      style={{ position: 'absolute', inset: 0, touchAction: 'pan-y' }}
      aria-hidden="true"
      onCreated={({ gl }) => {
        gl.domElement.addEventListener('webglcontextlost', (e) => {
          e.preventDefault();
          if (!gone.current) onError();
        });
      }}
    >
      <Jar
        stageRef={stageRef}
        count={count}
        jarNo={jarNo}
        subjects={subjects}
        dark={dark}
        tier={tier}
        onSlow={() => tierWant == null && setTier((t) => Math.min(2, t + 1))}
        turnSeq={turnSeq}
        lidReq={lidReq}
        stirSeq={stirSeq}
        onReady={onReady}
        onStatus={onStatus}
        onError={onError}
      />
    </Canvas>
  );
}

function Jar({ stageRef, count, jarNo, subjects, dark, tier, onSlow, turnSeq, lidReq, stirSeq, onReady, onStatus, onError }) {
  const gl = useThree((s) => s.gl);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const invalidate = useThree((s) => s.invalidate);
  const jarRef = useRef(null);
  const capRef = useRef(null);
  const marblesRef = useRef(null);
  const shadowRef = useRef(null);
  const capShadowRef = useRef(null);
  const [sim, setSim] = useState(null);
  const s = useRef(null); // per-frame state, never React state
  if (!s.current) {
    const full = count >= CAPACITY;
    s.current = {
      rig: new Rig(),
      acc: 0,
      born: new Float64Array(CAPACITY), // when a marble that drops in at the mouth appeared
      swap: null,
      fullAt: 0,
      press: null,
      hover: false,
      pointer: null,
      stirAt: null,
      stirVel: new THREE.Vector3(),
      stirTest: 0,
      releasedAt: 0,
      visible: true,
      frames: 0,
      deltas: [],
      jarNo,
      count,
      subjects,
      readyFired: false,
      knocks: 0,
      lastInfo: 0,
      lid: { state: full ? 'sealed' : 'open', t0: 0, yaw: ASIDE_YAW, ticks: 0, clicked: false },
      sealedFull: full,
      autoSealAt: 0,
      sealedSince: 0,
      wantLid: null,
      wantTurn: false,
      arrivals: [], // { kind: 'top' | 'mouth', at }
      fall: null,
      falls: 0,
      lastFallEnd: 0,
      topDrops: new Set(), // marbles that fell from the top and haven't landed yet
      zooming: false,
      fitKey: 0,
      fitOpen: { d: 0, cx: 0, ty: 0 },
      fitUp: { d: 0, cx: 0, ty: 0 },
      dist: 0,
      status: '',
      wakeAt: 0,
      wakeTimer: 0,
    };
  }
  const st = s.current;
  st.count = count;
  st.subjects = subjects;

  // ------------------------------------------------------------------ the world
  // Rapier loads (WebAssembly), then the jar's marbles are scattered and settled before anything
  // is drawn, in small slices so a slow device's main thread stays free for the question.
  useEffect(() => {
    let cancelled = false;
    let world = null;
    loadRapier()
      .then(async (R) => {
        if (cancelled) return;
        world = new JarSim(R, 7);
        world.scatter(count);
        const deadline = performance.now() + 4000;
        while (!world.resting && performance.now() < deadline) {
          const until = performance.now() + 6;
          while (!world.resting && performance.now() < until) world.step();
          await new Promise((r) => setTimeout(r, 0));
          if (cancelled) return;
        }
        setSim(world);
      })
      .catch((err) => {
        if (!cancelled) onError(err);
      });
    return () => {
      cancelled = true;
      world?.free();
    };
    // The first count only: later changes drop marbles in (the effect below).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ------------------------------------------------------------------ look
  const palette = useMemo(() => readPalette(dark), [dark]);
  const geo = useMemo(() => buildJarGeometry(tier), [tier]);
  const sphere = useMemo(() => new THREE.SphereGeometry(MARBLE_R, ...DETAIL[tier].sphere), [tier]);
  const looks = useMemo(() => marbleLooks(palette), [palette]);
  const mats = useMemo(() => {
    const shadow = new THREE.MeshBasicMaterial({ map: shadowTexture(), color: palette.shadow, transparent: true, opacity: dark ? 0.5 : 0.2, depthWrite: false });
    return {
      glass: glassMaterial(tier, palette.tint, palette.edge, palette.rim),
      band: metalMaterial(palette.metal, 0.34),
      lid: lidMaterial(palette.metal.clone().multiplyScalar(1.04)),
      marble: marbleMaterial({ body: palette.body, milk: palette.milk, caustic: palette.caustic, lightDir: LIGHT_DIR }),
      shadow,
      capShadow: shadow.clone(),
    };
  }, [tier, palette, dark]);
  useEffect(
    () => () => {
      mats.shadow.map?.dispose();
      Object.values(mats).forEach((m) => m.dispose());
    },
    [mats],
  );
  useEffect(() => () => Object.values(geo).forEach((g) => g.dispose()), [geo]);
  useEffect(() => () => sphere.dispose(), [sphere]);

  // Per-marble attributes for the shader: core color and (seed, milky), by slot.
  const attrs = useMemo(() => {
    const core = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 3), 3);
    const kind = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 2), 2);
    sphere.setAttribute('aCore', core);
    sphere.setAttribute('aMarble', kind);
    return { core, kind };
  }, [sphere]);
  const writeLook = (i) => {
    const l = looks[subjectIndex(st.subjects[i] || 'R')];
    attrs.core.setXYZ(i, l.core.r, l.core.g, l.core.b);
    attrs.kind.setXY(i, marbleSeed(i), l.milky ? 1 : 0);
    attrs.core.needsUpdate = true;
    attrs.kind.needsUpdate = true;
  };
  const writeLooks = () => {
    for (let i = 0; i < CAPACITY; i++) writeLook(i);
  };
  // New colors (theme) or subjects: repaint, except during a swap, when the old jar keeps its own.
  useEffect(() => {
    if (!st.swap) writeLooks();
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [looks, attrs, subjects, invalidate]);

  // The falling marble: a 2D canvas over the page, and a little scene to render its frames in.
  const bake = useMemo(() => {
    const g = sphere.clone();
    const core = new THREE.InstancedBufferAttribute(new Float32Array(3), 3);
    const kind = new THREE.InstancedBufferAttribute(new Float32Array(2), 2);
    g.setAttribute('aCore', core);
    g.setAttribute('aMarble', kind);
    const mesh = new THREE.InstancedMesh(g, mats.marble, 1);
    mesh.setMatrixAt(0, new THREE.Matrix4());
    mesh.frustumCulled = false;
    const bakeScene = new THREE.Scene();
    bakeScene.add(mesh);
    const light = new THREE.DirectionalLight(0xffffff, dark ? 1.1 : 1.35);
    light.position.copy(LIGHT_DIR).multiplyScalar(8);
    bakeScene.add(light);
    return { scene: bakeScene, mesh, core, kind, cam: new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 10), atlas: document.createElement('canvas'), geometry: g };
  }, [sphere, mats, dark]);
  useEffect(() => () => bake.geometry.dispose(), [bake]);
  const overlayRef = useRef(null);
  useEffect(() => {
    overlayRef.current = makeOverlay();
    return () => {
      overlayRef.current?.remove();
      overlayRef.current = null;
    };
  }, []);

  // Renderer, background (the page's own color, so the stage has no edge) and the studio reflections.
  useEffect(() => {
    gl.toneMapping = THREE.NeutralToneMapping;
    gl.toneMappingExposure = 1;
    gl.transmissionResolutionScale = TIERS[tier].transmissionScale;
    invalidate();
  }, [gl, tier, invalidate]);
  useEffect(() => {
    scene.background = palette.bg;
    bake.scene.background = palette.bg;
    invalidate();
  }, [scene, palette, bake, invalidate]);
  useEffect(() => {
    const env = studioEnvironment(gl, TIERS[tier].env, dark);
    scene.environment = env.texture;
    bake.scene.environment = env.texture;
    invalidate();
    return () => {
      scene.environment = null;
      bake.scene.environment = null;
      env.dispose();
    };
  }, [gl, scene, bake, tier, dark, invalidate]);

  useEffect(() => {
    if (stageRef.current) stageRef.current.dataset.tier = String(tier);
  }, [stageRef, tier]);

  // A new size: frame the jar again at once (the frame loop moves the camera).
  useEffect(() => {
    st.dist = 0;
    st.fitKey = 0;
    invalidate();
  }, [st, size, invalidate]);

  // ------------------------------------------------------------------ counts
  // Right answers arrive as a higher count: queue the new marbles. A full jar rolling over to a
  // new one swaps jars. Anything else (switching the dev HUD's test offset, a reset) rebuilds.
  useEffect(() => {
    if (!sim) return;
    const have = sim.count + st.arrivals.length + (st.fall ? 1 : 0);
    const now = performance.now();
    if (st.swap && jarNo === st.jarNo) {
      st.swap.next = count; // more right answers while the jars swap: the fresh jar gets them
    } else if (jarNo === st.jarNo + 1 && !st.swap) {
      st.swap = { t0: now, next: count };
      st.arrivals = [];
      endFall();
    } else if (jarNo !== st.jarNo || count < have || count - have > 12) {
      st.swap = null;
      st.arrivals = [];
      endFall();
      sim.clear();
      sim.scatter(count, st.subjects.map(subjectIndex));
      sim.settle(900);
      st.born.fill(0);
      st.topDrops.clear();
      st.rig.target.identity();
      const full = count >= CAPACITY;
      st.lid = { state: full ? 'sealed' : 'open', t0: now, yaw: ASIDE_YAW, ticks: 0, clicked: false };
      st.sealedFull = full;
      st.autoSealAt = 0;
      writeLooks();
    } else if (count > have) {
      const n = count - have;
      const kind = n <= 3 ? 'top' : 'mouth';
      const last = st.arrivals.length ? st.arrivals[st.arrivals.length - 1].at : now;
      for (let i = 0; i < n; i++) st.arrivals.push({ kind, at: Math.max(now, last) + (kind === 'mouth' ? (i + 1) * SPAWN_GAP_MS : 0) });
    }
    st.jarNo = jarNo;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, jarNo, sim, st, invalidate]);

  // "Turn over" (caption button, dev HUD): screw the cap on first if it's off, then roll it over.
  useEffect(() => {
    if (!turnSeq) return;
    st.wantTurn = true;
    invalidate();
  }, [turnSeq, st, invalidate]);
  // "Close lid" / "Open lid".
  useEffect(() => {
    if (!lidReq?.seq) return;
    st.wantLid = lidReq.want;
    invalidate();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lidReq?.seq, st, invalidate]);
  // The dev HUD's stir test: a quick circling stir for a few seconds.
  useEffect(() => {
    if (!stirSeq) return;
    st.stirTest = -1; // starts once the jar is open
    if (st.lid.state !== 'open') st.wantLid = 'open';
    invalidate();
  }, [stirSeq, st, invalidate]);

  // ------------------------------------------------------------------ pointer
  // Open: a mouse stirs by hovering; on touch a sideways drag stirs. Sealed: dragging turns the
  // jar. Anywhere: a click or tap (moving less than CLICK_SLOP) closes or opens the cap.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const qa = new THREE.Quaternion();
    const Z = new THREE.Vector3(0, 0, 1);
    const X = new THREE.Vector3(1, 0, 0);
    const click = () => {
      if (st.lid.state === 'open' || st.lid.state === 'opening') st.wantLid = 'sealed';
      else st.wantLid = 'open';
    };
    const enter = (e) => {
      if (e.pointerType === 'mouse') st.hover = true;
    };
    const leave = (e) => {
      if (e.pointerType !== 'mouse') return;
      st.hover = false;
      st.pointer = null;
      invalidate();
    };
    const down = (e) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      st.press = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, id: e.pointerId, touch: e.pointerType === 'touch', moved: false, mode: null };
      try {
        el.setPointerCapture(e.pointerId);
      } catch {
        /* capture is optional */
      }
      invalidate();
    };
    const move = (e) => {
      const p = st.press && st.press.id === e.pointerId ? st.press : null;
      if (p && !p.moved && Math.hypot(e.clientX - p.x0, e.clientY - p.y0) > CLICK_SLOP) {
        p.moved = true;
        if (st.lid.state === 'sealed') {
          p.mode = 'turn';
          st.rig.stiff = STIFF_DRAG;
          st.releasedAt = 0;
          el.dataset.dragging = 'true';
        } else p.mode = 'stir';
      }
      if (p?.mode === 'turn') {
        const k = (Math.PI * DRAG_TURN) / (el.clientWidth || 200);
        // Left-right rolls it over (about the line of sight); up-down tips it toward or away.
        st.rig.target.premultiply(qa.setFromAxisAngle(Z, -(e.clientX - p.x) * k));
        if (!p.touch) st.rig.target.premultiply(qa.setFromAxisAngle(X, (e.clientY - p.y) * k));
        st.rig.target.normalize();
      }
      if (p) {
        p.x = e.clientX;
        p.y = e.clientY;
      }
      if (e.pointerType === 'mouse' || p?.mode === 'stir') st.pointer = { x: e.clientX, y: e.clientY, t: performance.now() };
      invalidate();
    };
    const up = (e) => {
      const p = st.press;
      if (!p || p.id !== e.pointerId) return;
      st.press = null;
      if (p.mode === 'turn') {
        st.releasedAt = performance.now();
        delete el.dataset.dragging;
      }
      if (p.touch) st.pointer = null;
      if (!p.moved && e.type === 'pointerup') click();
      invalidate();
    };
    el.addEventListener('pointerenter', enter);
    el.addEventListener('pointerleave', leave);
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('lostpointercapture', up);
    return () => {
      el.removeEventListener('pointerenter', enter);
      el.removeEventListener('pointerleave', leave);
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('lostpointercapture', up);
    };
  }, [stageRef, st, invalidate]);

  // Pause while the jar is scrolled away or the tab is hidden; pick up where it left off.
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(([e]) => {
      st.visible = e.isIntersecting && document.visibilityState === 'visible';
      if (st.visible) invalidate();
    });
    io.observe(el);
    const onVis = () => {
      st.visible = document.visibilityState === 'visible';
      if (st.visible) invalidate();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      io.disconnect();
      document.removeEventListener('visibilitychange', onVis);
      clearTimeout(st.wakeTimer);
    };
  }, [stageRef, st, invalidate]);

  // Test hook (dev builds and ?dev=1): the marbles in the jar's frame and the loop's state.
  useEffect(() => {
    if (!devHudEnabled() || !sim) return undefined;
    window.__jar = () => ({
      count: sim.count,
      landed: sim.landed,
      entering: sim.entering,
      arrivals: st.arrivals.length,
      falling: !!st.fall,
      falls: st.falls,
      lid: st.lid.state,
      capY: capRef.current ? capRef.current.position.y : null,
      resting: sim.resting,
      tilt: st.rig.tilt(),
      gravity: { ...sim.gravity },
      frames: st.frames,
      tier,
      subjects: subjects.join(''),
      knocks: st.knocks,
      escapes: sim.marbles.reduce((n, m) => n + (m.escapes || 0), 0),
      marbles: sim.marbles.map((m) => ({ x: m.cur.x, y: m.cur.y, z: m.cur.z, sleeping: m.body.isSleeping() })),
    });
    return () => delete window.__jar;
  }, [sim, st, tier, subjects]);

  // ------------------------------------------------------------------ helpers for the loop
  const tmp = useMemo(
    () => ({
      m4: new THREE.Matrix4(),
      inv: new THREE.Matrix4(),
      q: new THREE.Quaternion(),
      q2: new THREE.Quaternion(),
      qa: new THREE.Quaternion(),
      v: new THREE.Vector3(),
      v2: new THREE.Vector3(),
      v3: new THREE.Vector3(),
      sc: new THREE.Vector3(),
      ndc: new THREE.Vector2(),
      ray: new THREE.Raycaster(),
      plane: new THREE.Plane(),
      size: new THREE.Vector2(),
      vp: new THREE.Vector4(),
      sci: new THREE.Vector4(),
      pose: {},
      fit: { d: 0, cx: 0, ty: 0 },
    }),
    [],
  );

  function endFall() {
    if (overlayRef.current) overlayRef.current.style.visibility = 'hidden';
    st.fall = null;
  }

  function startClose(now) {
    st.lid = { state: 'closing', t0: now, yaw: st.lid.yaw, ticks: 0, clicked: false };
    st.sealedSince = 0;
  }
  function startOpen(now) {
    st.lid = { state: 'opening', t0: now, yaw: 0, ticks: 0, clicked: false };
  }

  /** Where a point in the jar's frame lands on the page, in CSS pixels. */
  function toPage(x, y, z, rect, out) {
    tmp.v3.set(x, y, z).applyMatrix4(jarRef.current.matrixWorld).project(camera);
    out.x = rect.left + ((tmp.v3.x + 1) / 2) * rect.width;
    out.y = rect.top + ((1 - tmp.v3.y) / 2) * rect.height;
    return out;
  }

  /** The handoff point at the mouth on the page, and pixels per unit there (down and across). */
  function measureFall(f, rect) {
    const y = JAR.yRim + MARBLE_R + 0.01;
    const a = toPage(f.x, y, f.z, rect, { x: 0, y: 0 });
    const b = toPage(f.x, y - 0.1, f.z, rect, { x: 0, y: 0 });
    const c = toPage(f.x + 0.1, y, f.z, rect, { x: 0, y: 0 });
    f.hx = a.x;
    f.hy = a.y;
    f.ppu = Math.max(1, (b.y - a.y) / 0.1);
    f.ppuX = Math.max(1, Math.hypot(c.x - a.x, c.y - a.y) / 0.1);
  }

  /**
   * A marble starts falling from above the window to a point in the mouth: render its frames as
   * it turns (this renderer, a corner of this canvas, copied out before the frame is drawn over
   * it), then show the first. False when the mouth isn't far enough down the window to fall to.
   */
  function startFall() {
    const overlay = overlayRef.current;
    const jar = jarRef.current;
    if (!overlay || !jar) return false;
    jar.updateMatrixWorld();
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * MOUTH_R * 0.55;
    const f = { x: Math.cos(a) * r, z: Math.sin(a) * r, vy: 0, theta: Math.random() * Math.PI * 2, shown: -1, index: sim.count };
    const rect = gl.domElement.getBoundingClientRect();
    measureFall(f, rect);
    if (f.hy < FALL_ROOM || f.hx < 0 || f.hx > window.innerWidth || f.hy > window.innerHeight) return false;

    // The sprite: the marble's width at the mouth plus a pixel each side, in whole device pixels.
    const pr = gl.getPixelRatio();
    const diameter = 2 * MARBLE_R * f.ppuX;
    const Sd = Math.ceil((diameter + 2) * pr);
    const S = Sd / pr;
    f.S = S;
    f.Sd = Sd;
    f.y = -S / 2;
    f.q0 = randomQuat(new THREE.Quaternion());
    writeLook(f.index);
    const l = looks[subjectIndex(st.subjects[f.index] || 'R')];
    bake.core.setXYZ(0, l.core.r, l.core.g, l.core.b);
    bake.kind.setXY(0, marbleSeed(f.index), l.milky ? 1 : 0);
    bake.core.needsUpdate = true;
    bake.kind.needsUpdate = true;
    const half = S / 2 / f.ppuX;
    Object.assign(bake.cam, { left: -half, right: half, top: half, bottom: -half });
    bake.cam.updateProjectionMatrix();
    // Seen from where the real camera sees the mouth.
    jar.localToWorld(tmp.v.set(f.x, JAR.yRim + MARBLE_R, f.z));
    bake.cam.position.copy(camera.position).sub(tmp.v).normalize().multiplyScalar(4);
    bake.cam.up.set(0, 1, 0);
    bake.cam.lookAt(0, 0, 0);

    const atlas = bake.atlas;
    atlas.width = Sd * FALL_FRAMES;
    atlas.height = Sd;
    const ctx = atlas.getContext('2d');
    ctx.clearRect(0, 0, atlas.width, atlas.height);
    gl.getViewport(tmp.vp);
    gl.getScissor(tmp.sci);
    const scissorWas = gl.getScissorTest();
    gl.getDrawingBufferSize(tmp.size);
    gl.setScissorTest(true);
    gl.setViewport(0, 0, S, S);
    gl.setScissor(0, 0, S, S);
    for (let k = 0; k < FALL_FRAMES; k++) {
      bake.mesh.quaternion.setFromAxisAngle(FALL_AXIS, (k / FALL_FRAMES) * Math.PI * 2).multiply(f.q0);
      gl.render(bake.scene, bake.cam);
      ctx.drawImage(gl.domElement, 0, tmp.size.y - Sd, Sd, Sd, k * Sd, 0, Sd, Sd);
    }
    gl.setViewport(tmp.vp);
    gl.setScissor(tmp.sci);
    gl.setScissorTest(scissorWas);
    // Round, with a soft edge: keep only the marble's disc.
    ctx.globalCompositeOperation = 'destination-in';
    ctx.beginPath();
    const rad = (diameter / 2) * pr + 0.4;
    for (let k = 0; k < FALL_FRAMES; k++) {
      ctx.moveTo(k * Sd + Sd / 2 + rad, Sd / 2);
      ctx.arc(k * Sd + Sd / 2, Sd / 2, rad, 0, Math.PI * 2);
    }
    ctx.fill();
    ctx.globalCompositeOperation = 'source-over';

    overlay.width = Sd;
    overlay.height = Sd;
    overlay.style.width = `${S}px`;
    overlay.style.height = `${S}px`;
    st.fall = f;
    drawFall(f);
    overlay.style.visibility = 'visible';
    return true;
  }

  function frameOf(f) {
    return ((Math.round((f.theta / (Math.PI * 2)) * FALL_FRAMES) % FALL_FRAMES) + FALL_FRAMES) % FALL_FRAMES;
  }
  function drawFall(f) {
    const overlay = overlayRef.current;
    const k = frameOf(f);
    if (k !== f.shown) {
      const ctx = overlay.getContext('2d');
      ctx.clearRect(0, 0, f.Sd, f.Sd);
      ctx.drawImage(bake.atlas, k * f.Sd, 0, f.Sd, f.Sd, 0, 0, f.Sd, f.Sd);
      f.shown = k;
    }
    overlay.style.transform = `translate3d(${(f.hx - f.S / 2).toFixed(2)}px, ${(f.y - f.S / 2).toFixed(2)}px, 0)`;
  }

  /** A marble that appears at the mouth and drops in (when there's no room to fall, or many at once). */
  function mouthDrop(now) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * MOUTH_R * 0.6;
    const i = sim.count;
    writeLook(i);
    sim.drop(Math.cos(a) * r, Math.sin(a) * r, MOUTH_SPEED, subjectIndex(st.subjects[i] || 'R'));
    st.born[i] = now;
  }

  // ------------------------------------------------------------------ every frame
  useFrame((state, delta) => {
    const jar = jarRef.current;
    const cap = capRef.current;
    const mesh = marblesRef.current;
    if (!sim || !jar || !cap || !mesh) return;
    if (!st.visible) return; // no invalidate: the loop stops until it is visible again
    const now = performance.now();
    const dt = Math.min(delta, 1 / 20);
    st.frames++;
    const lid = st.lid;
    const animating = lid.state === 'closing' || lid.state === 'opening';
    const swapping = !!st.swap;
    const upright = st.rig.tilt() < UPRIGHT && !st.press;
    const quiet = !st.fall && st.arrivals.length === 0 && sim.entering === 0;

    // --- what she (or the count) asked for, once the jar can do it
    if (!animating && !swapping) {
      if (st.wantTurn) {
        if (lid.state === 'open' && quiet) startClose(now);
        else if (lid.state === 'sealed' && upright) {
          st.rig.stiff = STIFF_DRAG * 0.45;
          st.rig.target.setFromAxisAngle(tmp.v.set(0, 0, 1), -Math.PI * 0.999);
          st.releasedAt = now + 700;
          st.wantTurn = false;
        }
      } else if (st.wantLid === 'sealed') {
        if (lid.state === 'sealed') st.wantLid = null;
        else if (quiet) {
          startClose(now);
          st.wantLid = null;
        }
      } else if (st.wantLid === 'open') {
        if (lid.state === 'open') st.wantLid = null;
        else if (upright && !st.releasedAt) {
          startOpen(now);
          st.wantLid = null;
        }
      } else if (lid.state === 'sealed' && st.arrivals.length && upright && !st.releasedAt) {
        startOpen(now); // a right answer while it's sealed: unscrew first, then the marble drops
      } else if (lid.state === 'open' && st.autoSealAt && now >= st.autoSealAt) {
        st.autoSealAt = 0;
        if (quiet) startClose(now);
      } else if (lid.state === 'sealed' && sim.count < CAPACITY) {
        // Standing, left alone: open again after a while.
        const idle = upright && !st.hover && !st.releasedAt && st.rig.w.lengthSq() < 1e-6;
        if (!idle) st.sealedSince = 0;
        else if (!st.sealedSince) st.sealedSince = now;
        else if (now - st.sealedSince >= REOPEN_MS) startOpen(now);
      }
    }
    // The 40th marble has landed: seal it shortly (once per jar).
    if (sim.count >= CAPACITY && sim.landed >= CAPACITY && !st.sealedFull && lid.state === 'open') {
      st.sealedFull = true;
      st.autoSealAt = now + AUTO_SEAL_MS;
    }

    // --- the cap
    const pose = lidPose(st.lid, now, tmp.pose);
    if (st.lid.state === 'closing') {
      const t = now - st.lid.t0;
      const screwFrom = CLOSE.swing + CLOSE.descend;
      if (t >= screwFrom) {
        const ticks = Math.min(Math.floor((TURN + SNUG - pose.yaw) / (Math.PI / 4)), 10);
        for (; st.lid.ticks < ticks; st.lid.ticks++) threadTick(0.45);
      }
      if (!st.lid.clicked && t >= screwFrom + CLOSE.screw + CLOSE.snug * 0.45) {
        st.lid.clicked = true;
        sealClick();
        if (sim.count >= CAPACITY) st.fullAt = now;
      }
      if (t >= CLOSE_MS) {
        st.lid = { state: 'sealed', t0: now, yaw: 0, ticks: 0, clicked: false };
        st.sealedSince = 0;
      }
    } else if (st.lid.state === 'opening') {
      const t = now - st.lid.t0;
      if (t >= OPEN.loosen) {
        const ticks = Math.min(1 + Math.floor((pose.yaw - SNUG) / (Math.PI / 4)), 11);
        for (; st.lid.ticks < ticks; st.lid.ticks++) threadTick(st.lid.ticks === 0 ? 0.6 : 0.4);
      }
      if (t >= OPEN_MS) {
        metalTink();
        st.lid = { state: 'open', t0: now, yaw: TURN + SNUG + 0.5, ticks: 0, clicked: false };
      }
    }

    // --- turning (sealed only): right itself after she lets go
    if (!st.press && st.releasedAt && now - st.releasedAt > HOLD_MS) {
      st.rig.stiff = STIFF_RETURN;
      st.rig.target.identity();
      st.releasedAt = 0;
    }
    const turning = st.rig.update(dt);

    // --- frame the jar
    const aspect = size.width / Math.max(1, size.height);
    if (st.fitKey !== aspect) {
      fitView(OPEN_POINTS, IDENTITY, ELEV_OPEN, aspect, camera.fov, true, st.fitOpen);
      fitView(JAR_POINTS, IDENTITY, ELEV_SEALED, aspect, camera.fov, false, st.fitUp);
      st.fitKey = aspect;
    }
    const p = pose.p;
    let want = 0;
    let cx = 0;
    let ty = 0;
    if (p >= 1) {
      fitView(JAR_POINTS, st.rig.q, ELEV_SEALED, aspect, camera.fov, false, tmp.fit);
      want = tmp.fit.d;
      ty = tmp.fit.ty;
    } else {
      want = lerp(st.fitOpen.d, st.fitUp.d, p);
      cx = lerp(st.fitOpen.cx, 0, p);
      ty = lerp(st.fitOpen.ty, st.fitUp.ty, p);
    }
    if (!st.dist) st.dist = want;
    else st.dist += (want - st.dist) * (1 - Math.exp(-dt / (want > st.dist ? ZOOM_OUT_TAU : ZOOM_IN_TAU)));
    const zooming = Math.abs(want - st.dist) > 0.002;
    if (!zooming) st.dist = want;
    st.zooming = zooming;
    const elev = lerp(ELEV_OPEN, ELEV_SEALED, p);
    camera.position.set(cx, ty + st.dist * Math.sin(elev), st.dist * Math.cos(elev));
    camera.lookAt(cx, ty, 0);

    // --- swapping a full jar for a fresh, open one
    let lift = 0;
    if (st.swap) {
      const t = now - st.swap.t0;
      if (t < SWAP_OUT_MS) lift = SWAP_LIFT * easeIn(t / SWAP_OUT_MS);
      else {
        if (!st.swap.cleared) {
          sim.clear();
          st.born.fill(0);
          st.topDrops.clear();
          st.rig.q.identity();
          st.rig.target.identity();
          st.rig.w.set(0, 0, 0);
          st.releasedAt = 0;
          st.lid = { state: 'open', t0: now, yaw: ASIDE_YAW, ticks: 0, clicked: false };
          st.sealedFull = false;
          st.autoSealAt = 0;
          st.wantTurn = false;
          st.wantLid = null;
          writeLooks();
          st.swap.cleared = true;
        }
        const u = (t - SWAP_OUT_MS) / SWAP_IN_MS;
        if (u < 1) lift = SWAP_LIFT * (1 - easeOut(u));
        else {
          const next = st.swap.next;
          st.swap = null;
          const kind = next <= 3 ? 'top' : 'mouth';
          for (let i = 0; i < next; i++) st.arrivals.push({ kind, at: now + 120 + (kind === 'mouth' ? i * SPAWN_GAP_MS : 0) });
        }
      }
    }

    // --- new marbles, once the jar is open, standing and framed
    if (!st.swap && st.lid.state === 'open' && !st.fall && st.arrivals.length && upright && !zooming) {
      const a = st.arrivals[0];
      if (sim.count >= CAPACITY) st.arrivals = [];
      else if (a.at <= now && now - st.lastFallEnd >= FALL_GAP_MS) {
        st.arrivals.shift();
        if (a.kind !== 'top' || !startFall()) mouthDrop(now);
      }
    }

    // --- the falling marble: gravity with air drag, handed to the physics at the mouth
    if (st.fall) {
      const f = st.fall;
      measureFall(f, gl.domElement.getBoundingClientRect());
      const g = G * f.ppu;
      const top = FALL_TERMINAL * f.ppu;
      f.vy += g * (1 - (f.vy / top) ** 2) * dt;
      f.y += f.vy * dt;
      f.theta += FALL_SPIN * dt;
      if (f.y >= f.hy) {
        const k = frameOf(f);
        const q = tmp.q.setFromAxisAngle(FALL_AXIS, (k / FALL_FRAMES) * Math.PI * 2).multiply(f.q0);
        const i = sim.count;
        writeLook(i);
        sim.drop(f.x, f.z, f.vy / f.ppu, subjectIndex(st.subjects[i] || 'R'), {
          q: { x: q.x, y: q.y, z: q.z, w: q.w },
          w: { x: FALL_AXIS.x * FALL_SPIN, y: FALL_AXIS.y * FALL_SPIN, z: FALL_AXIS.z * FALL_SPIN },
        });
        st.topDrops.add(i);
        st.falls++;
        st.lastFallEnd = now;
        endFall();
      } else drawFall(f);
    }

    // --- stirring: the pointer's line of sight through the jar, at the pointer's pace
    let stirring = false;
    if (st.lid.state === 'open' && !st.swap) {
      let target = null;
      if (st.stirTest === -1) st.stirTest = now;
      if (st.stirTest > 0) {
        const t = (now - st.stirTest) / 1000;
        if (t * 1000 > STIR_TEST_MS) st.stirTest = 0;
        else {
          const w = Math.PI * 2 * 1.6;
          target = tmp.v.set(0.55 * Math.cos(w * t), -0.85 + 0.2 * Math.sin(0.7 * w * t), 0.55 * Math.sin(w * t));
        }
      } else if (st.pointer && now - st.pointer.t < STIR_IDLE_MS) {
        const rect = gl.domElement.getBoundingClientRect();
        tmp.ndc.set(((st.pointer.x - rect.left) / rect.width) * 2 - 1, -((st.pointer.y - rect.top) / rect.height) * 2 + 1);
        tmp.ray.setFromCamera(tmp.ndc, camera);
        // Where the line of sight crosses the plane through the jar's axis, facing the camera.
        camera.getWorldDirection(tmp.v2);
        tmp.plane.setFromNormalAndCoplanarPoint(tmp.v2.negate(), jar.getWorldPosition(tmp.v3));
        if (tmp.ray.ray.intersectPlane(tmp.plane, tmp.v)) target = tmp.v.applyMatrix4(tmp.inv.copy(jar.matrixWorld).invert());
      }
      if (target) {
        if (st.stirAt) {
          tmp.v2.copy(target).sub(st.stirAt).divideScalar(Math.max(dt, 1 / 240));
          st.stirVel.lerp(tmp.v2, STIR_EASE);
        } else st.stirAt = new THREE.Vector3();
        st.stirAt.copy(target);
        const origin = tmp.v2.copy(camera.position).applyMatrix4(tmp.inv.copy(jar.matrixWorld).invert());
        const dir = tmp.v3.copy(target).sub(origin).normalize();
        sim.setStir({ origin: { x: origin.x, y: origin.y, z: origin.z }, dir: { x: dir.x, y: dir.y, z: dir.z }, move: { x: st.stirVel.x, y: st.stirVel.y, z: st.stirVel.z } });
        stirring = true;
      }
    }
    if (!stirring) {
      if (st.stirAt) sim.setStir(null);
      st.stirAt = null;
      st.stirVel.set(0, 0, 0);
    }

    // --- physics at a fixed 60 Hz
    if (!st.swap || st.swap.cleared) {
      sim.setTilt(st.rig.q);
      st.acc += dt;
      let n = 0;
      while (st.acc >= STEP && n < 4) {
        const knocks = sim.step();
        st.acc -= STEP;
        n++;
        for (const k of knocks) {
          st.knocks++;
          const pan = Math.max(-1, Math.min(1, k.x));
          if (k.first && st.topDrops.has(k.i)) {
            st.topDrops.delete(k.i);
            plink(k.strength, pan, marbleSeed(k.i));
          } else clink(k.strength, pan, marbleSeed(k.i));
        }
      }
      if (n === 4) st.acc = 0;
    }
    const alpha = Math.min(1, st.acc / STEP);

    // --- the jar and its cap
    let swell = 1;
    if (st.fullAt && now >= st.fullAt) {
      const u = (now - st.fullAt) / FULL_MS;
      if (u < 1) swell = 1 + FULL_SWELL * Math.sin(Math.PI * u);
      else st.fullAt = 0;
    }
    jar.quaternion.copy(st.rig.q).multiply(tmp.qa.setFromAxisAngle(Y_AXIS, pose.twist));
    jar.position.set(0, lift, 0);
    jar.scale.setScalar(swell);
    cap.position.set(pose.x, pose.y, pose.z);
    cap.quaternion.setFromAxisAngle(SWING_AXIS, pose.tilt).multiply(tmp.qa.setFromAxisAngle(Y_AXIS, pose.yaw));

    // --- the marbles, blended between the last two physics steps
    let growing = false;
    sim.marbles.forEach((m, i) => {
      const a = m.prev;
      const b = m.cur;
      tmp.v.set(a.x + (b.x - a.x) * alpha, a.y + (b.y - a.y) * alpha, a.z + (b.z - a.z) * alpha);
      tmp.q.set(a.qx, a.qy, a.qz, a.qw);
      tmp.q2.set(b.qx, b.qy, b.qz, b.qw);
      tmp.q.slerp(tmp.q2, alpha);
      let g = 1;
      if (st.born[i]) {
        const u = (now - st.born[i]) / SPAWN_MS;
        if (u < 1) {
          g = easeOut(Math.max(0, u));
          growing = true;
        } else st.born[i] = 0;
      }
      tmp.sc.setScalar(Math.max(0.001, g));
      mesh.setMatrixAt(i, tmp.m4.compose(tmp.v, tmp.q, tmp.sc));
    });
    mesh.count = sim.count;
    mesh.instanceMatrix.needsUpdate = true;

    // --- shadows: the jar's fades as it leaves upright or upside down, and with the lift; the
    // cap's while it is lifted off the table
    const base = dark ? 0.5 : 0.2;
    const sh = shadowRef.current;
    if (sh) {
      const c = Math.abs(Math.cos(st.rig.tilt()));
      sh.material.opacity = base * c ** 6 * Math.max(0, 1 - lift / 1.5);
      sh.scale.set(2.5 + 0.6 * (1 - c), 0.9, 1);
    }
    const csh = capShadowRef.current;
    if (csh) {
      const up = Math.max(0, pose.y - ASIDE.y);
      csh.position.set(pose.x, Y_BOTTOM - 0.011, pose.z);
      csh.material.opacity = base * 0.9 * Math.max(0, 1 - up / 0.9) ** 2;
      csh.visible = csh.material.opacity > 0.002;
    }

    // --- keep going while anything moves; judge the frame rate over busy spells
    const busy =
      !!st.press || turning || zooming || animating || !!st.swap || !!st.fall || stirring || st.stirTest !== 0 || !sim.resting || growing || st.fullAt > 0 || st.releasedAt > 0 || (st.arrivals.length > 0 && st.arrivals[0].at <= now && st.lid.state !== 'sealed') || st.wantTurn;
    if (busy) {
      if (delta < 0.25) st.deltas.push(delta);
      if (st.deltas.length >= JUDGE_FRAMES) {
        const sorted = [...st.deltas].sort((x, y) => x - y);
        if (sorted[sorted.length >> 1] > SLOW_FRAME && tier < 2) onSlow();
        st.deltas = [];
      }
      invalidate();
    } else {
      st.deltas = [];
      // Nothing moves, but something is due later (the next marble, sealing, opening again): wake then.
      let due = Infinity;
      if (st.arrivals.length) due = Math.min(due, st.arrivals[0].at);
      if (st.autoSealAt) due = Math.min(due, st.autoSealAt);
      if (st.lid.state === 'sealed' && st.sealedSince) due = Math.min(due, st.sealedSince + REOPEN_MS);
      if (st.lid.state === 'sealed' && st.arrivals.length) due = now;
      if (due < Infinity && due !== st.wakeAt) {
        st.wakeAt = due;
        clearTimeout(st.wakeTimer);
        st.wakeTimer = setTimeout(() => {
          st.wakeAt = 0;
          invalidate();
        }, Math.max(16, due - now + 8));
      }
    }

    // First frame with the settled pile: the stage can fade in.
    if (!st.readyFired) {
      st.readyFired = true;
      requestAnimationFrame(() => onReady());
    }
    // Tell the stage the lid's way and how many marbles are still on their way (the caption
    // counts a marble once it lands).
    const lidWay = st.lid.state === 'open' || st.lid.state === 'opening' ? 'open' : 'sealed';
    const pending = st.swap ? st.count : Math.max(0, st.count - sim.landed);
    const status = `${lidWay}:${pending}`;
    if (status !== st.status) {
      st.status = status;
      onStatus({ lid: lidWay, pending });
    }
    if (now - st.lastInfo > 250 || !busy) {
      st.lastInfo = now;
      if (devHudEnabled()) jarStore.set({ info: { count: sim.count, landed: sim.landed, resting: sim.resting, tier, busy, frames: st.frames, knocks: st.knocks, lid: st.lid.state, falls: st.falls } });
    }
  });

  return (
    <>
      <directionalLight position={LIGHT_DIR.clone().multiplyScalar(8)} intensity={dark ? 1.1 : 1.35} />
      <mesh ref={shadowRef} rotation-x={-Math.PI / 2} position={[0, Y_BOTTOM - 0.012, 0]} material={mats.shadow} renderOrder={-1}>
        <circleGeometry args={[0.62, 48]} />
      </mesh>
      <group ref={jarRef}>
        <instancedMesh ref={marblesRef} args={[sphere, mats.marble, CAPACITY]} frustumCulled={false} />
        <group ref={capRef}>
          <mesh geometry={geo.band} material={mats.band} />
          <mesh geometry={geo.lid} material={mats.lid} />
        </group>
        <mesh ref={capShadowRef} rotation-x={-Math.PI / 2} scale={[1.75, 1.75, 1]} material={mats.capShadow} renderOrder={-1}>
          <circleGeometry args={[0.62, 40]} />
        </mesh>
        <mesh geometry={geo.glass} material={mats.glass} />
        <mesh geometry={geo.threads} material={mats.glass} />
        <mesh geometry={geo.marks} material={mats.glass} />
      </group>
    </>
  );
}
