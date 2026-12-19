// The marble jar's shape and physics, shared by the 3D scene and the tests. Pure: it takes the
// Rapier module as an argument, so it runs in the browser and in Node alike.
//
// Units are the jar's own: the inside of the body is 1 wide in radius, and y = 0 is about its
// middle, which is also the point it turns around. The physics lives in this frame. Turning the
// jar never moves a wall: gravity turns the other way instead (see JarSim.setTilt), so a fast flip
// can't sweep a wall through a marble, and the colliders stay fixed and simple.

/** Right answers one jar holds. Every 40th fills it; the next one starts a fresh jar. */
export const CAPACITY = 40;
export const MARBLE_R = 0.262;

export const JAR = {
  r: 1, // inside radius of the body
  wall: 0.075, // glass thickness
  base: 0.2, // glass under the inside floor
  yFloor: -1.45, // inside floor
  yShoulder: 0.72, // the straight body ends, the shoulder starts
  rNeck: 0.78, // inside radius of the neck
  yNeck: 1.12, // the shoulder ends, the neck starts
  yRim: 1.5, // top of the glass; the lid's underside rests here
};

/** How far from the axis the inside wall is at height y (the shoulder as a straight chord). */
export function innerRadiusAt(y) {
  if (y <= JAR.yShoulder) return JAR.r;
  if (y >= JAR.yNeck) return JAR.rNeck;
  const t = (y - JAR.yShoulder) / (JAR.yNeck - JAR.yShoulder);
  return JAR.r + (JAR.rNeck - JAR.r) * t;
}

export function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The inside outline in (distance from the axis, height): floor, body, shoulder, neck, lid. */
const OUTLINE = [
  [0, JAR.yFloor, JAR.r, JAR.yFloor],
  [JAR.r, JAR.yFloor, JAR.r, JAR.yShoulder],
  [JAR.r, JAR.yShoulder, JAR.rNeck, JAR.yNeck],
  [JAR.rNeck, JAR.yNeck, JAR.rNeck, JAR.yRim],
  [JAR.rNeck, JAR.yRim, 0, JAR.yRim],
];
const inCavity = (r, y) => y >= JAR.yFloor && y <= JAR.yRim && r <= innerRadiusAt(y);

/** How far a marble centred at (r, y) sinks into the glass; null when it doesn't, past SLACK. */
const SLACK = 0.05;
export function cavityPush(r, y) {
  let best = null;
  for (const [x0, y0, x1, y1] of OUTLINE) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const t = Math.max(0, Math.min(1, ((r - x0) * dx + (y - y0) * dy) / (dx * dx + dy * dy)));
    const cx = x0 + dx * t;
    const cy = y0 + dy * t;
    const d = Math.hypot(r - cx, y - cy);
    if (!best || d < best.d) best = { d, cx, cy };
  }
  const inside = inCavity(r, y);
  const sink = inside ? MARBLE_R - best.d : MARBLE_R + best.d;
  if (sink <= SLACK) return null;
  // Back along the line from the nearest wall point, to just touching it.
  let nx = r - best.cx;
  let ny = y - best.cy;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  if (!inside) {
    nx = -nx;
    ny = -ny;
  }
  return { r: Math.max(0, best.cx + nx * MARBLE_R), y: best.cy + ny * MARBLE_R, sink };
}

const STEP = 1 / 60;
/* Two solver steps per 60 Hz step: when the whole pile falls the length of the jar at once (a */
/* flip), the bottom layer otherwise sinks up to 0.08 into the glass for a frame. While any    */
/* marble moves faster than FAST, FAST_SUBSTEPS (a marble landing from the top of the screen). */
const SUBSTEPS = 2;
const FAST = 6;
const FAST_SUBSTEPS = 4;
/** No marble ever moves faster than this: the jar's terminal speed, so no step can tunnel. */
const MAX_SPEED = 12;
/** Contacts start this far before touching, so a fast marble meets the glass instead of sinking in. */
const PREDICTION = 0.05;
export const G = 22; // units/s²: quick and light, like small glass marbles, without looking floaty
const T = 0.35; // collider thickness, well over a marble's travel in one step
const SEGMENTS = 20; // flat wall panels around the circle (their inside faces touch the curve)

/** Glass on glass: hard and a little bouncy, so the marbles click instead of thudding. */
const FRICTION = 0.25;
const RESTITUTION = 0.32;
const LINEAR_DAMPING = 0.12;
const ANGULAR_DAMPING = 0.4; // balls roll forever in a physics engine; this lets them come to rest

/**
 * Rolling resistance, which the engine doesn't model: a marble slower than ROLL_SLOW loses
 * ROLL_DAMP of its speed and spin each step, so a pile stops creeping within a second of the
 * last knock instead of rolling on for many seconds. Falling marbles pass ROLL_SLOW in two steps.
 */
const ROLL_SLOW = 0.6;
const ROLL_DAMP = 0.1;

/** At rest when every marble stays this slow for REST_STEPS steps; then all are put to sleep. */
const REST_SPEED = 0.06;
const REST_SPIN = 0.35;
const REST_STEPS = 24;
/** A change in velocity beyond gravity's own this big in one step is a knock (for the clinks). */
const KNOCK = 1.1;

/**
 * Stirring: the pointer, moving through the open jar, draws the marbles near its line of sight
 * along with it. A capped nudge to their velocity, never a solid body: a solid finger pinning a
 * marble against the glass is how marbles get squeezed out of a jar in a physics engine.
 */
const STIR_RADIUS = 0.62;
const STIR_MAX = 5; // units/s: the fastest the pointer can drag marbles
const STIR_GRIP = 0.3; // share of the gap to the pointer's velocity closed per step, at the centre
const STIR_PART = 1.2; // units/s outward from the line at the centre, while moving

/* Collision groups (membership << 16 | filter). The ceiling at the rim is there even while the
   jar is open, so a stirred marble can never leave; a marble dropping in ignores it until it is
   inside. */
const G_WALL = 0x0001;
const G_CEIL = 0x0002;
const G_MARBLE = 0x0004;
const groups = (member, filter) => ((member << 16) | filter) >>> 0;
const WALL_GROUPS = groups(G_WALL, 0xffff);
const CEIL_GROUPS = groups(G_CEIL, 0xffff);
const MARBLE_GROUPS = groups(G_MARBLE, 0xffff);
const ENTERING_GROUPS = groups(G_MARBLE, 0xffff & ~G_CEIL);
/** Highest a marble can be inside the jar; an entering one is inside below this. */
const INSIDE_Y = JAR.yRim - MARBLE_R - 0.02;
/** Farthest from the axis a marble can drop through the mouth. */
export const MOUTH_R = JAR.rNeck - MARBLE_R - 0.05;

function yawQuat(a) {
  return { x: 0, y: Math.sin(a / 2), z: 0, w: Math.cos(a / 2) };
}
function mulQuat(a, b) {
  return {
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  };
}

/**
 * The inside of the jar as fixed boxes: floor, lid, and rings of panels for the body, the
 * shoulder and the neck. Each panel's inside face is tangent to the curve, so the corners between
 * panels sit under a hundredth outside the glass.
 */
function buildWalls(R, world) {
  const fixed = world.createRigidBody(R.RigidBodyDesc.fixed());
  const add = (desc, g = WALL_GROUPS) => world.createCollider(desc.setFriction(FRICTION).setRestitution(RESTITUTION).setCollisionGroups(g), fixed);
  const wide = JAR.r + 0.6;
  add(R.ColliderDesc.cuboid(wide, T, wide).setTranslation(0, JAR.yFloor - T, 0));
  add(R.ColliderDesc.cuboid(wide, T, wide).setTranslation(0, JAR.yRim + T, 0), CEIL_GROUPS);

  // A ring of panels between (r0, y0) and (r1, y1): local x points out, local y runs along the
  // wall, local z along the circle.
  const ring = (r0, y0, r1, y1) => {
    const dr = r1 - r0;
    const dy = y1 - y0;
    const len = Math.hypot(dr, dy);
    const nx = dy / len; // outward normal in (radial, y)
    const ny = -dr / len;
    const rm = (r0 + r1) / 2;
    const ym = (y0 + y1) / 2;
    const lean = Math.atan2(-dr, dy); // tilt about the tangent so local y runs along the wall
    const tilt = { x: 0, y: 0, z: Math.sin(lean / 2), w: Math.cos(lean / 2) };
    const half = Math.max(r0, r1) * Math.tan(Math.PI / SEGMENTS) + 0.04;
    for (let i = 0; i < SEGMENTS; i++) {
      const a = (i / SEGMENTS) * Math.PI * 2;
      const cr = rm + nx * T;
      const q = mulQuat(yawQuat(-a), tilt);
      add(
        R.ColliderDesc.cuboid(T, len / 2 + 0.06, half)
          .setTranslation(cr * Math.cos(a), ym + ny * T, cr * Math.sin(a))
          .setRotation(q),
      );
    }
  };
  ring(JAR.r, JAR.yFloor - 0.1, JAR.r, JAR.yShoulder);
  ring(JAR.r, JAR.yShoulder, JAR.rNeck, JAR.yNeck);
  ring(JAR.rNeck, JAR.yNeck, JAR.rNeck, JAR.yRim + 0.1);
}

/**
 * The jar's marbles in their own physics world (Rapier, stepped by the caller at 60 Hz).
 * Positions and rotations of the last two steps are kept, so drawing can blend between them on
 * screens faster than 60 Hz.
 */
export class JarSim {
  constructor(R, seed = 7, options = {}) {
    this.R = R;
    this.world = new R.World({ x: 0, y: -G, z: 0 });
    this.world.timestep = STEP / SUBSTEPS;
    this.world.numSolverIterations = 6;
    this.world.integrationParameters.normalizedPredictionDistance = options.prediction ?? PREDICTION;
    this.fastSubsteps = options.fastSubsteps ?? FAST_SUBSTEPS;
    this.maxSpeed = options.maxSpeed ?? MAX_SPEED;
    this.fast = false;
    this.stirInput = null;
    this.marbles = [];
    this.rand = mulberry32(seed);
    this.restSteps = 0;
    this.resting = false;
    this.gravity = { x: 0, y: -G, z: 0 };
    buildWalls(R, this.world);
  }

  get count() {
    return this.marbles.length;
  }

  /** One marble at a point inside the jar, at rest. `look` picks its colors and kind. */
  add(x, y, z, look = this.marbles.length) {
    return this.#create(x, y, z, look, 0, false, {});
  }

  /**
   * A marble dropping in through the open mouth, at (x, z) within MOUTH_R of the axis, falling at
   * `speed` (capped at MAX_SPEED). It passes the ceiling at the rim, then is an ordinary marble
   * once inside. Its first knock is marked `first` (the plink as it lands).
   */
  drop(x, z, speed, look = this.marbles.length, extra = {}) {
    const r = Math.hypot(x, z);
    const k = r > MOUTH_R ? MOUTH_R / r : 1;
    return this.#create(x * k, JAR.yRim + MARBLE_R + 0.01, z * k, look, Math.min(speed, this.maxSpeed), true, extra);
  }

  /** extra: `q` (rotation, else random), `w` (spin, rad/s), `seed` (kept on the marble for drawing). */
  #create(x, y, z, look, down, entering, extra) {
    const R = this.R;
    const desc = R.RigidBodyDesc.dynamic()
      .setTranslation(x, y, z)
      .setRotation(extra.q || randomQuat(this.rand))
      .setLinvel(0, -down, 0);
    if (extra.w) desc.setAngvel(extra.w);
    const body = this.world.createRigidBody(
      desc
        .setLinearDamping(LINEAR_DAMPING)
        .setAngularDamping(ANGULAR_DAMPING)
        .setCcdEnabled(true),
    );
    const collider = this.world.createCollider(
      R.ColliderDesc.ball(MARBLE_R)
        .setDensity(2.5)
        .setFriction(FRICTION)
        .setRestitution(RESTITUTION)
        .setCollisionGroups(entering ? ENTERING_GROUPS : MARBLE_GROUPS),
      body,
    );
    const t = body.translation();
    const q = body.rotation();
    const pose = { x: t.x, y: t.y, z: t.z, qx: q.x, qy: q.y, qz: q.z, qw: q.w };
    this.marbles.push({ body, collider, look, seed: extra.seed, entering, landed: !entering, prev: { ...pose }, cur: pose, v: { x: 0, y: -down, z: 0 } });
    this.wake();
    return this.marbles.length - 1;
  }

  /**
   * Stir with the pointer: a line of sight through the jar (`origin`, unit `dir`, in the jar's
   * frame) moving at `move` (units/s, across the line). null when the pointer is away.
   */
  setStir(input) {
    this.stirInput = input;
    if (input && Math.hypot(input.move.x, input.move.y, input.move.z) > 0.05) this.wake();
  }

  #applyStir() {
    const s = this.stirInput;
    if (!s) return;
    let { x: mx, y: my, z: mz } = s.move;
    const ms = Math.hypot(mx, my, mz);
    if (ms < 0.05) return;
    if (ms > STIR_MAX) {
      mx *= STIR_MAX / ms;
      my *= STIR_MAX / ms;
      mz *= STIR_MAX / ms;
    }
    const pace = Math.min(1, ms / STIR_MAX);
    const { origin: o, dir: d } = s;
    for (const m of this.marbles) {
      if (m.entering) continue;
      const c = m.cur;
      const px = c.x - o.x;
      const py = c.y - o.y;
      const pz = c.z - o.z;
      const along = px * d.x + py * d.y + pz * d.z;
      const ox = px - d.x * along;
      const oy = py - d.y * along;
      const oz = pz - d.z * along;
      const dist = Math.hypot(ox, oy, oz);
      if (dist >= STIR_RADIUS) continue;
      const w = (1 - dist / STIR_RADIUS) ** 2;
      const v = m.body.linvel();
      const grip = STIR_GRIP * w;
      const part = dist > 1e-4 ? (STIR_PART * w * pace) / dist : 0;
      m.body.setLinvel(
        {
          x: v.x + (mx - v.x) * grip + ox * part,
          y: v.y + (my - v.y) * grip + oy * part,
          z: v.z + (mz - v.z) * grip + oz * part,
        },
        true,
      );
    }
  }

  /** `n` marbles scattered loosely in the lower jar, not touching; settle() lets them fall into a pile. */
  scatter(n, looks = null) {
    const placed = [];
    const minD = MARBLE_R * 2 + 0.02;
    let height = 0.6 + n * 0.07;
    for (let i = 0; i < n; i++) {
      let p = null;
      for (let tries = 0; tries < 400 && !p; tries++) {
        const y = JAR.yFloor + MARBLE_R + 0.02 + this.rand() * height;
        const rMax = innerRadiusAt(y + MARBLE_R) - MARBLE_R - 0.03;
        const a = this.rand() * Math.PI * 2;
        const rr = Math.sqrt(this.rand()) * rMax;
        const c = { x: rr * Math.cos(a), y, z: rr * Math.sin(a) };
        if (c.y > JAR.yRim - MARBLE_R - 0.05) continue;
        if (placed.every((o) => (o.x - c.x) ** 2 + (o.y - c.y) ** 2 + (o.z - c.z) ** 2 >= minD * minD)) p = c;
        if (tries % 100 === 99) height += 0.3;
      }
      if (!p) p = { x: 0, y: JAR.yShoulder, z: 0 }; // never expected: the jar has room for CAPACITY
      placed.push(p);
      this.add(p.x, p.y, p.z, looks ? looks[i] : i);
    }
  }

  /**
   * Where a new marble appears: the free spot inside the jar furthest against gravity (under the
   * lid when upright, by the floor when upside down), so it falls onto the pile.
   */
  spawnPoint() {
    const g = this.gravity;
    const gl = Math.hypot(g.x, g.y, g.z) || 1;
    const up = { x: -g.x / gl, y: -g.y / gl, z: -g.z / gl };
    let best = null;
    let bestScore = -Infinity;
    for (let i = 0; i < 64; i++) {
      const y = JAR.yFloor + MARBLE_R + 0.03 + this.rand() * (JAR.yRim - JAR.yFloor - 2 * MARBLE_R - 0.06);
      const rMax = innerRadiusAt(y + MARBLE_R) - MARBLE_R - 0.04;
      const a = this.rand() * Math.PI * 2;
      const rr = Math.sqrt(this.rand()) * rMax;
      const c = { x: rr * Math.cos(a), y, z: rr * Math.sin(a) };
      const clear = this.marbles.every((m) => {
        const p = m.cur;
        return (p.x - c.x) ** 2 + (p.y - c.y) ** 2 + (p.z - c.z) ** 2 >= (MARBLE_R * 2 + 0.03) ** 2;
      });
      if (!clear) continue;
      // Furthest against gravity, and toward the middle so it doesn't scrape the wall.
      const score = c.x * up.x + c.y * up.y + c.z * up.z - 0.25 * rr;
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
    return best || { x: 0, y: (JAR.yShoulder + JAR.yNeck) / 2, z: 0 };
  }

  clear() {
    for (const m of this.marbles) this.world.removeRigidBody(m.body);
    this.marbles = [];
    this.resting = false;
    this.restSteps = 0;
  }

  /** Marbles that have landed (a dropped one counts from its first knock, or once all rest). */
  get landed() {
    return this.marbles.reduce((n, m) => n + (m.landed ? 1 : 0), 0);
  }

  /** Marbles still dropping in through the mouth. */
  get entering() {
    return this.marbles.reduce((n, m) => n + (m.entering ? 1 : 0), 0);
  }

  /** Gravity in the jar's frame, for a jar turned by the unit quaternion q (world from jar). */
  setTilt(q) {
    // Rotate world down (0, -G, 0) into the jar's frame: conj(q) * v * q.
    const { x, y, z, w } = q;
    const vx = 0;
    const vy = -G;
    const vz = 0;
    // t = 2 * cross(-q.xyz, v); v' = v + w*t + cross(-q.xyz, t)
    const qx = -x;
    const qy = -y;
    const qz = -z;
    const tx = 2 * (qy * vz - qz * vy);
    const ty = 2 * (qz * vx - qx * vz);
    const tz = 2 * (qx * vy - qy * vx);
    const g = {
      x: vx + w * tx + (qy * tz - qz * ty),
      y: vy + w * ty + (qz * tx - qx * tz),
      z: vz + w * tz + (qx * ty - qy * tx),
    };
    const o = this.gravity;
    const moved = Math.abs(g.x - o.x) + Math.abs(g.y - o.y) + Math.abs(g.z - o.z) > 0.02;
    this.gravity = g;
    this.world.gravity = g;
    if (moved) this.wake();
    return moved;
  }

  wake() {
    this.resting = false;
    this.restSteps = 0;
    for (const m of this.marbles) m.body.wakeUp();
  }

  /**
   * One 60 Hz step (SUBSTEPS solver steps, FAST_SUBSTEPS while anything is fast). Returns the
   * knocks (marble index, strength 0-1, `first` for a dropped marble landing) for the sounds.
   */
  step() {
    const knocks = [];
    if (this.resting) return knocks;
    for (const m of this.marbles) Object.assign(m.prev, m.cur);
    this.#applyStir();
    const n = this.fast ? this.fastSubsteps : SUBSTEPS;
    this.world.timestep = STEP / n;
    const cap = this.maxSpeed;
    for (let k = 0; k < n; k++) {
      this.world.step();
      for (const m of this.marbles) {
        const v = m.body.linvel();
        const sp = Math.hypot(v.x, v.y, v.z);
        if (sp > cap) m.body.setLinvel({ x: (v.x * cap) / sp, y: (v.y * cap) / sp, z: (v.z * cap) / sp }, false);
      }
    }
    let calm = true;
    let fast = false;
    const g = this.gravity;
    this.marbles.forEach((m, i) => {
      const b = m.body;
      const t = b.translation();
      const q = b.rotation();
      let v = b.linvel();
      let w = b.angvel();
      if (m.entering && t.y < INSIDE_Y) {
        m.entering = false;
        m.collider.setCollisionGroups(MARBLE_GROUPS);
      }
      if (Math.hypot(v.x, v.y, v.z) < ROLL_SLOW) {
        const k = 1 - ROLL_DAMP;
        v = { x: v.x * k, y: v.y * k, z: v.z * k };
        w = { x: w.x * k, y: w.y * k, z: w.z * k };
        b.setLinvel(v, false);
        b.setAngvel(w, false);
      }
      // A knock: the velocity changed by more than gravity alone would change it.
      const dx = v.x - m.v.x - g.x * STEP;
      const dy = v.y - m.v.y - g.y * STEP;
      const dz = v.z - m.v.z - g.z * STEP;
      const dv = Math.hypot(dx, dy, dz);
      if (dv > KNOCK && !b.isSleeping()) {
        knocks.push({ i, strength: Math.min(1, (dv - KNOCK) / 5), x: t.x, first: !m.landed });
        m.landed = true;
      }
      m.v = { x: v.x, y: v.y, z: v.z };
      if (Math.hypot(v.x, v.y, v.z) > FAST) fast = true;
      const c = m.cur;
      c.x = t.x;
      c.y = t.y;
      c.z = t.z;
      c.qx = q.x;
      c.qy = q.y;
      c.qz = q.z;
      c.qw = q.w;
      if (Math.hypot(v.x, v.y, v.z) > REST_SPEED || Math.hypot(w.x, w.y, w.z) > REST_SPIN || m.entering) calm = false;
      if (!m.entering) this.contain(m);
    });
    this.fast = fast;
    this.restSteps = calm ? this.restSteps + 1 : 0;
    if (this.restSteps >= REST_STEPS) {
      this.resting = true;
      for (const m of this.marbles) {
        m.landed = true;
        m.body.sleep();
        Object.assign(m.prev, m.cur);
        m.v = { x: 0, y: 0, z: 0 };
      }
    }
    return knocks;
  }

  /**
   * A marble the solver pushed into the glass by more than a little (a flip at speed is when it
   * could happen) is put back just inside, its speed dropped. Measured against the real inside
   * outline (cavityPush), so a marble resting on the shoulder is never nudged.
   */
  contain(m) {
    const c = m.cur;
    const rr = Math.hypot(c.x, c.z);
    const fix = cavityPush(rr, c.y);
    if (!fix) return;
    const k = rr > 1e-6 ? fix.r / rr : 0;
    const x = c.x * k;
    const z = c.z * k;
    m.body.setTranslation({ x, y: fix.y, z }, true);
    m.body.setLinvel({ x: m.v.x * 0.2, y: m.v.y * 0.2, z: m.v.z * 0.2 }, true);
    c.x = x;
    c.y = fix.y;
    c.z = z;
    m.escapes = (m.escapes || 0) + 1;
  }

  /** Step without drawing, up to `maxSteps`, until the pile rests. Returns true once it does. */
  settle(maxSteps) {
    for (let i = 0; i < maxSteps && !this.resting; i++) this.step();
    return this.resting;
  }

  free() {
    this.world.free();
    this.marbles = [];
  }
}

function randomQuat(rand) {
  // Uniform random rotation (Shoemake).
  const u1 = rand();
  const u2 = rand() * Math.PI * 2;
  const u3 = rand() * Math.PI * 2;
  const a = Math.sqrt(1 - u1);
  const b = Math.sqrt(u1);
  return { x: a * Math.sin(u2), y: a * Math.cos(u2), z: b * Math.sin(u3), w: b * Math.cos(u3) };
}
