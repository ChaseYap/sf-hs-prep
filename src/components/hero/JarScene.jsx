// Home's 3D marble jar: React Three Fiber + Rapier physics, loaded on its own (HeroJar).
//
// Everything is made in code: a lathed glass jar, marbles in the five topic colors, a studio
// light environment (three's RoomEnvironment, rendered once) and a baked contact shadow.
//
// Smoothness rules:
// - Physics runs at a fixed 1/60 s step with interpolation, so a slow or dropped frame shows the
//   same motion, only with fewer pictures of it. Rapier clamps a long frame to 0.5 s of steps.
// - The canvas draws on demand: only while a marble moves or the pointer stirs them. Settled
//   marbles fall asleep, and with nothing awake no frames are drawn at all. Off screen or in a
//   hidden tab, physics pauses. Waking from idle resets the clock, so there is no catch-up jump.
// - Old marbles lie still in a packed bed (one fixed body, one instanced mesh); only the newest
//   30 (18 on 4-core laptops, 12 on phones) move.
// - drei's PerformanceMonitor watches the frame rate. When it drops, quality steps down in this
//   order: pixel density, then shadows, then how many marbles move. It steps back up slowly (at
//   most once every 6 s). If it keeps swinging between tiers, or is still too slow at the lowest
//   tier, the still picture takes over. Pixel density goes
//   through the Canvas dpr (the pattern drei documents for PerformanceMonitor); AdaptiveDpr and
//   AdaptiveEvents are mounted for R3F's own regression signal.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { BallCollider, CuboidCollider, Physics, RigidBody, useAfterPhysicsStep, useBeforePhysicsStep, useRapier } from '@react-three/rapier';
import { PerformanceMonitor } from '@react-three/drei/core/PerformanceMonitor.js';
import { AdaptiveDpr } from '@react-three/drei/core/AdaptiveDpr.js';
import { AdaptiveEvents } from '@react-three/drei/core/AdaptiveEvents.js';
import { ContactShadows } from '@react-three/drei/core/ContactShadows.js';
import { MARBLE_GROUPS } from '../../config/exams.js';
import { rng } from '../../lib/jarGeometry.js';
import { devHudEnabled } from '../../lib/devFlags.js';
import { BODY_CAP, CAMERA, JAR, MARBLE_R } from '../../lib/jar3d.js';

// React Three Fiber 9 still makes a THREE.Clock, which three r183+ reports as deprecated on
// every load. Drop only that one notice; every other three.js message goes to the console.
THREE.setConsoleFunction?.((type, message, ...rest) => {
  if (type === 'warn' && String(message).startsWith('THREE.Clock: This module has been deprecated')) return;
  console[type](message, ...rest);
});

// Rapier's WebAssembly loader (wasm-bindgen glue in @dimforge/rapier3d-compat 0.19) reports its
// own init call as deprecated. While the scene starts, drop only that one notice; the filter is
// removed when the first frame is drawn or the scene closes.
let quietUntilStarted = null;
function quietRapierInit() {
  if (quietUntilStarted) return;
  const warn = console.warn;
  console.warn = (...args) => {
    if (String(args[0]).startsWith('using deprecated parameters for the initialization function')) return;
    warn.apply(console, args);
  };
  quietUntilStarted = () => {
    if (console.warn !== warn) console.warn = warn;
  };
}
quietRapierInit();
const endQuiet = () => quietUntilStarted?.();

const GRAVITY = [0, -25, 0];
const BOTTOM = -0.12; // underside of the glass base; the inside floor is at y = 0
/** Quality tiers, lowest first: [max pixel density, shadows, all moving marbles]. */
const TIERS = [
  { dpr: 1, shadows: false, allBodies: false },
  { dpr: 1, shadows: false, allBodies: true },
  { dpr: 1.5, shadows: true, allBodies: true },
  { dpr: 2, shadows: true, allBodies: true },
];
const PUSH_R = 0.5; // marbles this close to the pointer are pushed away
const PULL_R = 1.5; // further out, up to here, they drift gently toward it
const PUSH = 70;
const PULL = 7;
// The push comes from a point that follows the mouse: each step it closes this share of the gap,
// and never moves more than PUSH_STEP (about 5 units a second). A fast flick sweeps through the
// marbles at that speed instead of jumping, so they get nudged along rather than flung.
const PUSH_EASE = 0.3;
const PUSH_STEP = 0.085;
const MAX_SPEED = 6; // units a second
// Rising faster than this would carry a marble out of the glass (the height gained is v² / 2g).
const MAX_UP = 3.8;
// A click jolts the jar, like tapping it on the table. Only marbles resting on something below
// them are thrown up; one already in the air feels nothing until it lands. So clicking fast
// keeps them hopping at the same height instead of throwing them higher each time.
const JOLT_UP = [2.3, 3.3]; // upward speed a resting marble gets, units a second
const JOLT_SIDE = 0.9; // the jar's sideways jolt (the same way for every marble), plus a little scatter
const JOLT_GAP_MS = 180; // a jolted marble is left alone this long, until physics has moved it

const cssColor = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888888';

// ------------------------------------------------------------------ glass
/** The jar's profile, turned on a lathe: thick base, straight wall, rounded rim, inner wall. */
function jarGeometry() {
  const o = JAR.outer;
  const i = JAR.inner;
  const b = JAR.base;
  const pts = [new THREE.Vector2(0, BOTTOM)];
  pts.push(new THREE.Vector2(o - b, BOTTOM));
  for (let k = 1; k <= 8; k++) {
    const a = -Math.PI / 2 + (k / 8) * (Math.PI / 2);
    pts.push(new THREE.Vector2(o - b + Math.cos(a) * b, BOTTOM + b + Math.sin(a) * b));
  }
  pts.push(new THREE.Vector2(o, JAR.height - 0.025));
  const lip = (o - i) / 2;
  for (let k = 1; k <= 6; k++) {
    const a = (k / 6) * Math.PI;
    pts.push(new THREE.Vector2(i + lip + Math.cos(a) * lip, JAR.height - 0.025 + Math.sin(a) * 0.03));
  }
  pts.push(new THREE.Vector2(i, 0.06));
  pts.push(new THREE.Vector2(i - 0.05, 0));
  pts.push(new THREE.Vector2(0, 0));
  return new THREE.LatheGeometry(pts, 112);
}

/** Clear glass: see-through in the middle, denser toward the edges (Fresnel), lit by the room. */
function glassMaterial(side) {
  const mat = new THREE.MeshPhysicalMaterial({
    color: '#9AA6B8',
    roughness: 0.03,
    metalness: 0,
    specularIntensity: 0.6,
    transparent: true,
    opacity: 0.02,
    depthWrite: false,
    side,
    envMapIntensity: 0.7,
  });
  mat.userData.edge = { value: 0.42 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uEdge = mat.userData.edge;
    shader.fragmentShader = shader.fragmentShader
      .replace('void main() {', 'uniform float uEdge;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `float fres = pow( 1.0 - abs( dot( normalize( normal ), normalize( vViewPosition ) ) ), 2.2 );
diffuseColor.a = clamp( diffuseColor.a + fres * uEdge, 0.0, 1.0 );
#include <opaque_fragment>`,
      );
  };
  return mat;
}

function Glass({ dark }) {
  const geometry = useMemo(jarGeometry, []);
  const [back, front] = useMemo(() => [glassMaterial(THREE.BackSide), glassMaterial(THREE.FrontSide)], []);
  useEffect(() => {
    for (const m of [back, front]) {
      m.color.set(dark ? '#C9D3E6' : '#5D6A80');
      m.userData.edge.value = dark ? 0.3 : 0.34;
    }
  }, [dark, back, front]);
  useEffect(() => () => [geometry, back, front].forEach((x) => x.dispose()), [geometry, back, front]);
  return (
    <>
      <mesh geometry={geometry} material={back} renderOrder={1} receiveShadow />
      <mesh geometry={geometry} material={front} renderOrder={2} />
    </>
  );
}

// ------------------------------------------------------------------ physics walls and bed
function Walls() {
  const n = 28;
  const t = 0.12;
  const r = JAR.inner + t;
  const half = r * Math.tan(Math.PI / n) * 1.1;
  // Far taller than the glass, so a pushed marble can never come to rest on top of a wall.
  const h = (JAR.height + 6) / 2;
  return (
    <RigidBody type="fixed" colliders={false} friction={0.3}>
      {Array.from({ length: n }, (_, k) => {
        const a = (k / n) * Math.PI * 2;
        return <CuboidCollider key={k} args={[t, h, half]} position={[Math.cos(a) * r, h, Math.sin(a) * r]} rotation={[0, -a, 0]} friction={0.3} restitution={0.15} />;
      })}
      <CuboidCollider args={[JAR.inner + 0.3, 0.12, JAR.inner + 0.3]} position={[0, -0.12, 0]} friction={0.6} restitution={0.2} />
    </RigidBody>
  );
}

const sphere = new THREE.SphereGeometry(MARBLE_R, 32, 20);
const marbleMaterial = () =>
  new THREE.MeshPhysicalMaterial({ roughness: 0.18, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.1 });

/** The settled marbles: one fixed body of ball colliders, drawn as one instanced mesh. */
function Bed({ ids, slots, count, colors }) {
  const ref = useRef(null);
  const material = useMemo(marbleMaterial, []);
  useLayoutEffect(() => {
    const mesh = ref.current;
    if (!mesh) return;
    const m = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      m.makeTranslation(slots[i][0], slots[i][1], slots[i][2]);
      mesh.setMatrixAt(i, m);
      mesh.setColorAt(i, c.set(colors[ids[i]]));
    }
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }, [ids, slots, count, colors]);
  useEffect(() => () => material.dispose(), [material]);
  if (!count) return null;
  return (
    <>
      <RigidBody type="fixed" colliders={false} friction={0.55}>
        {slots.slice(0, count).map((p, i) => (
          <BallCollider key={i} args={[MARBLE_R]} position={p} friction={0.55} restitution={0.2} />
        ))}
      </RigidBody>
      <instancedMesh ref={ref} args={[sphere, material, count]} castShadow receiveShadow />
    </>
  );
}

// ------------------------------------------------------------------ moving marbles
function Marbles({ jar, drop, colors, activeCount, apiRef, wake }) {
  const bodies = useRef([]);
  // x, y: where the mouse is. px, py: the point the push comes from, following it (null: not yet).
  const pointer = useRef({ active: false, x: 0, y: 0, px: null, py: null, last: 0 });
  const joltedAt = useRef([]);
  const { camera } = useThree();
  const { world } = useRapier();
  const k = jar.n - jar.bed;
  // Developer builds and ?dev=1 only: read the moving marbles from the test scripts.
  useEffect(() => {
    if (!devHudEnabled()) return undefined;
    window.__heroJar = () => bodies.current.map((b) => b && { ...b.translation(), speed: Math.hypot(...Object.values(b.linvel())), sleeping: b.isSleeping(), dynamic: b.isDynamic() });
    return () => delete window.__heroJar;
  }, []);
  const materials = useMemo(() => Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, marbleMaterial()])), []);
  useEffect(() => {
    for (const g of MARBLE_GROUPS) materials[g.id].color.set(colors[g.id]);
  }, [colors, materials]);
  useEffect(() => () => Object.values(materials).forEach((m) => m.dispose()), [materials]);

  // Where each moving marble starts: settled in its slot, or (first Home of a visit) above the
  // jar in a loose column, so they pour in one after another.
  const starts = useMemo(() => {
    const rand = rng(jar.n * 31 + 7);
    return Array.from({ length: k }, (_, j) => {
      const slot = jar.slots[jar.bed + j];
      if (!drop) return [slot[0], slot[1] + 0.002, slot[2]];
      return [(rand() - 0.5) * 0.7, JAR.height + 0.6 + j * 0.42, (rand() - 0.5) * 0.7];
    });
    // The start positions are fixed when the scene mounts.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The pointer, as a point on the plane through the jar's middle that faces the camera.
  useEffect(() => {
    const ray = new THREE.Raycaster();
    const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
    const hit = new THREE.Vector3();
    apiRef.current.pointer = (nx, ny) => {
      const p = pointer.current;
      if (nx === null || nx === undefined) {
        p.active = false;
        p.px = p.py = null;
        return;
      }
      ray.setFromCamera({ x: nx, y: ny }, camera);
      if (!ray.ray.intersectPlane(plane, hit)) return;
      p.active = true;
      p.x = hit.x;
      p.y = hit.y;
      p.last = performance.now();
      wake();
    };

    // Is this marble resting on something (the floor, the bed, another marble) rather than in
    // the air? It is if one of its contacts lies below its middle.
    const below = -MARBLE_R * 0.35;
    const supported = (b) => {
      const c = b.collider(0);
      const y = b.translation().y;
      let yes = false;
      world.contactPairsWith(c, (other) => {
        if (yes) return;
        world.contactPair(c, other, (m) => {
          for (let i = 0; !yes && i < m.numSolverContacts(); i++) {
            if (m.solverContactPoint(i).y - y < below) yes = true;
          }
        });
      });
      return yes;
    };

    apiRef.current.shake = () => {
      const rand = Math.random;
      const now = performance.now();
      const a = rand() * Math.PI * 2;
      const side = { x: Math.cos(a) * JOLT_SIDE, z: Math.sin(a) * JOLT_SIDE * 0.5 };
      bodies.current.forEach((b, j) => {
        if (!b || !b.isDynamic()) return;
        if (now - (joltedAt.current[j] || 0) < JOLT_GAP_MS) return;
        // A sleeping marble is lying on something; an awake one must be touching from below.
        if (!b.isSleeping() && !supported(b)) return;
        joltedAt.current[j] = now;
        const v = b.linvel();
        const up = JOLT_UP[0] + rand() * (JOLT_UP[1] - JOLT_UP[0]);
        b.setLinvel(
          { x: v.x + side.x + (rand() - 0.5) * 0.6, y: Math.max(v.y, 0) + up, z: v.z + side.z + (rand() - 0.5) * 0.6 },
          true,
        );
        const w = b.angvel();
        b.setAngvel({ x: w.x + (rand() - 0.5) * 6, y: w.y + (rand() - 0.5) * 6, z: w.z + (rand() - 0.5) * 6 }, true);
      });
      wake();
    };
  }, [apiRef, camera, wake, world]);

  // Pointer push and pull, before each fixed step. It fades out 0.3 to 0.9 s after the pointer
  // stops, so the marbles can settle and sleep under a resting pointer.
  useBeforePhysicsStep(() => {
    const p = pointer.current;
    if (!p.active) return;
    // The push point follows the mouse at a capped speed (see PUSH_EASE).
    if (p.px === null) {
      p.px = p.x;
      p.py = p.y;
    } else {
      let sx = (p.x - p.px) * PUSH_EASE;
      let sy = (p.y - p.py) * PUSH_EASE;
      const len = Math.hypot(sx, sy);
      if (len > PUSH_STEP) {
        sx *= PUSH_STEP / len;
        sy *= PUSH_STEP / len;
      }
      p.px += sx;
      p.py += sy;
    }
    const activity = Math.min(1, Math.max(0, 1 - (performance.now() - p.last - 300) / 600));
    if (activity <= 0) return;
    const dt = 1 / 60;
    for (const b of bodies.current) {
      if (!b || !b.isDynamic()) continue;
      const t = b.translation();
      const dx = t.x - p.px;
      const dy = t.y - p.py;
      const d = Math.hypot(dx, dy) || 1e-4;
      if (d > PULL_R) continue;
      const m = b.mass() * dt * activity;
      if (d < PUSH_R) {
        const s = PUSH * (1 - d / PUSH_R) * m;
        b.applyImpulse({ x: (dx / d) * s, y: (dy / d) * s * 0.6, z: -0.15 * s }, true);
      } else {
        b.applyImpulse({ x: (-dx / d) * PULL * m, y: 0, z: 0 }, true);
      }
    }
  });

  // After each step: a marble that ever gets out of the glass goes back in at the top; speed is
  // capped and a soft lid above the rim slows anything flying up; and a marble that has been calm
  // for half a second is put to sleep (spheres have no rolling resistance, so without this a pile
  // keeps creeping for seconds and the scene keeps drawing).
  const calm = useRef([]);
  useAfterPhysicsStep(() => {
    const pointerBusy = pointer.current.active && performance.now() - pointer.current.last < 900;
    bodies.current.forEach((b, j) => {
      if (!b || !b.isDynamic() || b.isSleeping()) return;
      const t = b.translation();
      if (t.y < -0.6 || Math.hypot(t.x, t.z) > JAR.inner + 0.3) {
        b.setTranslation({ x: (Math.random() - 0.5) * 0.4, y: JAR.height - 0.3, z: (Math.random() - 0.5) * 0.4 }, true);
        b.setLinvel({ x: 0, y: 0, z: 0 }, true);
        return;
      }
      const v = b.linvel();
      const speed = Math.hypot(v.x, v.y, v.z);
      const lid = t.y > JAR.height + 0.1 && v.y > 0;
      if (speed > MAX_SPEED || v.y > MAX_UP || lid) {
        const k = Math.min(1, MAX_SPEED / speed);
        const vy = lid ? v.y * 0.5 : Math.min(v.y * k, MAX_UP);
        b.setLinvel({ x: v.x * k, y: vy, z: v.z * k }, true);
      }
      const w = b.angvel();
      const still = speed < 0.12 && Math.hypot(w.x, w.y, w.z) < 0.8;
      calm.current[j] = still ? (calm.current[j] || 0) + 1 : 0;
      if (!pointerBusy && calm.current[j] > 30) {
        b.sleep();
        calm.current[j] = 0;
      }
    });
  });

  return starts.map((pos, j) => {
    const g = jar.ids[jar.bed + j];
    return (
      <RigidBody
        key={j}
        ref={(b) => (bodies.current[j] = b)}
        type={j < activeCount ? 'dynamic' : 'fixed'}
        position={pos}
        colliders={false}
        ccd
        linearDamping={0.3}
        angularDamping={1.4}
      >
        <BallCollider args={[MARBLE_R]} friction={0.55} restitution={0.22} density={1} />
        <mesh geometry={sphere} material={materials[g]} castShadow receiveShadow />
      </RigidBody>
    );
  });
}

// ------------------------------------------------------------------ lights, environment, start-up
function Studio({ shadows, dark }) {
  const { gl, scene } = useThree();
  const light = useRef(null);
  useLayoutEffect(() => {
    const pmrem = new THREE.PMREMGenerator(gl);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.04).texture;
    scene.environment = env;
    room.dispose?.();
    pmrem.dispose();
    return () => {
      scene.environment = null;
      env.dispose();
    };
  }, [gl, scene]);
  useEffect(() => {
    scene.environmentIntensity = dark ? 0.7 : 0.9;
  }, [dark, scene]);
  useLayoutEffect(() => {
    const l = light.current;
    l.target.position.set(0, 0.8, 0);
    l.target.updateMatrixWorld();
    const cam = l.shadow.camera;
    Object.assign(cam, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.4, near: 2, far: 14 });
    cam.updateProjectionMatrix();
  }, []);
  return (
    <>
      <directionalLight
        ref={light}
        position={[2.6, 7.2, 3.6]}
        intensity={dark ? 1.6 : 2.1}
        castShadow={shadows}
        shadow-mapSize={[1024, 1024]}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-radius={4}
      />
      <hemisphereLight args={['#FFFFFF', dark ? '#1D2128' : '#D8DDE4', dark ? 0.35 : 0.5]} />
    </>
  );
}

/**
 * Compiles every shader in the background before the first frame (no stall on a slow device),
 * then starts drawing on demand and tells HeroJar once the first frame is on screen.
 */
function StartUp({ onStarted, apiRef, lastFrame, awakeUntil, wake }) {
  const { gl, scene, camera, get, invalidate } = useThree();
  const sent = useRef(false);
  useEffect(() => {
    let alive = true;
    const go = () => {
      if (!alive) return;
      get().setFrameloop('demand');
      wake();
    };
    (gl.compileAsync ? gl.compileAsync(scene, camera) : Promise.resolve()).then(go, go);
    const lost = (e) => {
      e.preventDefault();
      apiRef.current?.fallback();
    };
    gl.domElement.addEventListener('webglcontextlost', lost);
    return () => {
      alive = false;
      gl.domElement.removeEventListener('webglcontextlost', lost);
    };
  }, [gl, scene, camera, get, apiRef, wake]);
  useFrame(() => {
    lastFrame.current = performance.now();
    if (lastFrame.current < awakeUntil.current) invalidate();
    if (sent.current) return;
    sent.current = true;
    endQuiet();
    requestAnimationFrame(onStarted); // after this frame has been drawn
  });
  return null;
}

function Quality({ tier, moving }) {
  const { gl } = useThree();
  const t = TIERS[tier];
  useEffect(() => {
    // For the test scripts: the quality the scene is drawing at.
    Object.assign(gl.domElement.dataset, { tier: String(tier), shadows: String(t.shadows), moving: String(moving) });
  }, [gl, tier, t, moving]);
  return null;
}

/** jar: from heroMarbles(). drop: pour the moving marbles in from above. apiRef: HeroJar's handle. */
export function JarScene({ jar, drop, dark, quality, apiRef, onReady, onFallback }) {
  const [tier, setTier] = useState(quality.tier);
  const [paused, setPaused] = useState(false);
  const lastChange = useRef(performance.now());
  const tierRef = useRef(tier);
  tierRef.current = tier;
  const swings = useRef({ dir: 0, count: 0, floor: 0 });
  const lastFrame = useRef(0);
  const store = useRef(null);
  const [initialDpr] = useState(() => Math.min(window.devicePixelRatio || 1, 2));
  const onFallbackRef = useRef(onFallback);
  onFallbackRef.current = onFallback;
  const [colors, setColors] = useState(() => Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, cssColor(`--marble-${g.id}`)])));

  // Theme switch: read the marble colors again once the new theme is on <html>.
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      setColors(Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, cssColor(`--marble-${g.id}`)])));
      store.current?.invalidate();
    });
    return () => cancelAnimationFrame(id);
  }, [dark]);

  /**
   * Draw again after being idle, without simulating the idle time, and keep drawing for 250 ms.
   * Rapier only reports bodies as active after a step, and a step needs 1/60 s of frames, so a
   * single frame would never get there: the scene would stop before anything moved.
   */
  const awakeUntil = useRef(0);
  const wake = useMemo(
    () => () => {
      const s = store.current;
      if (!s) return;
      const now = performance.now();
      if (now - lastFrame.current > 80) s.clock.getDelta();
      awakeUntil.current = now + 250;
      s.invalidate();
    },
    [],
  );
  // HeroJar's handle. Marbles adds pointer() and shake() once the physics world is up.
  useLayoutEffect(() => {
    apiRef.current = {
      pointer: () => {},
      shake: () => {},
      setPaused: (p) => {
        setPaused(p);
        if (!p) requestAnimationFrame(wake);
      },
      fallback: () => onFallbackRef.current(),
    };
    return () => {
      apiRef.current = null;
    };
  }, [apiRef, wake]);

  const t = TIERS[tier];
  const activeCount = t.allBodies ? quality.bodies : Math.min(quality.bodies, BODY_CAP.low >> 1 || 6);
  const dpr = Math.min(t.dpr, initialDpr);
  // Only real tier changes count as swings. drei's own flipflops counter also counts every
  // "incline" at the top tier, which a steady 60 fps sends every 2.5 s, so it would give up on a
  // jar that runs perfectly after about 12 s of motion.
  const step = (dir) => {
    const now = performance.now();
    const s = swings.current;
    if (dir > 0) {
      if (tierRef.current >= quality.tier) return; // already at the top
      if (now - lastChange.current < 6000) return; // recover slowly
    } else if (tierRef.current <= 0) {
      // At the lowest tier and still too slow, twice in a row: the still picture is kinder.
      if (++s.floor >= 2) onFallbackRef.current();
      return;
    }
    if (s.dir && dir !== s.dir && ++s.count > 4) {
      onFallbackRef.current(); // it keeps swinging between two tiers
      return;
    }
    s.dir = dir;
    s.floor = 0;
    lastChange.current = now;
    setTier((x) => Math.max(0, Math.min(quality.tier, x + dir)));
  };

  return (
    <Canvas
      frameloop="never"
      dpr={dpr}
      shadows="percentage"
      camera={{ position: CAMERA.position, fov: CAMERA.fov, near: 0.5, far: 30 }}
      gl={{ antialias: true, alpha: true, powerPreference: 'default' }}
      onCreated={(state) => {
        store.current = state;
        state.gl.toneMapping = THREE.NeutralToneMapping;
        state.camera.lookAt(...CAMERA.target);
      }}
      aria-hidden="true"
      tabIndex={-1}
    >
      <PerformanceMonitor onDecline={() => step(-1)} onIncline={() => step(1)} />
      <AdaptiveDpr />
      <AdaptiveEvents />
      <Quality tier={tier} moving={activeCount} />
      <Studio shadows={t.shadows} dark={dark} />
      <ContactShadows position={[0, BOTTOM - 0.005, 0]} scale={4.2} far={1.6} blur={2.6} resolution={256} frames={1} opacity={dark ? 0.75 : 0.42} color="#0B0D11" />
      <Physics timeStep={1 / 60} interpolate gravity={GRAVITY} paused={paused} colliders={false}>
        <Walls />
        <Bed ids={jar.ids} slots={jar.slots} count={jar.bed} colors={colors} />
        <Marbles jar={jar} drop={drop} colors={colors} activeCount={activeCount} apiRef={apiRef} wake={wake} />
        <Glass dark={dark} />
        <StartUp onStarted={onReady} apiRef={apiRef} lastFrame={lastFrame} awakeUntil={awakeUntil} wake={wake} />
      </Physics>
    </Canvas>
  );
}
