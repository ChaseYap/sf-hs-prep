// The Matter.js marble jar. Loaded on demand (with matter-js) by MarbleJar, never at startup.
//
// - One glossy sprite per section color is drawn once on an offscreen canvas, then stamped
//   with drawImage. Marbles don't rotate on screen (the light comes from the top left).
// - No per-frame blur, glow, shadow or CSS filter: the glass and glow are SVG layers around
//   the canvas, and only the fading oldest marbles use canvas opacity.
// - The loop runs only while something moves: it stops when the pile is still, and pauses
//   when the jar is off screen or the tab is hidden.
import Matter from 'matter-js';
import { MARBLE_GROUPS } from '../config/exams.js';
import { BODY_PATH, INNER, JAR_VISIBLE_MAX, MARBLE_R, VIEW_W, packedSlots, rng } from './jarGeometry.js';

const { Engine, Bodies, Body, Composite, Sleeping } = Matter;

const STEP_MS = 1000 / 60;
const SETTLE_STEPS = 150; // pre-stepped before the jar is shown, so the marbles start settled
const SETTLE_BUDGET_MS = 6; // most main-thread time one settle chunk may take between frames, so no frame is dropped
// In a long idle period (no frame due for 40 ms or more: nothing on screen is moving), a chunk may
// take up to 20 ms. Idle callbacks come about once per idle period (~50 ms), so 6 ms chunks alone
// used a tenth of the spare time and a slow Chromebook waited seconds for the jar.
const LONG_IDLE_MS = 40;
const LONG_IDLE_BUDGET_MS = 20;
const FADE_MS = 600; // oldest marbles fade out past the visible cap
const MAX_RUN_MS = 9000; // stop the loop this long after the last drop or shake, even if not quite still
const MARBLE = { restitution: 0.2, friction: 0.02, frictionStatic: 0.3, frictionAir: 0.008, density: 0.002, slop: 0.03, sleepThreshold: 40 };

/**
 * Waits for spare main-thread time and returns how many ms of it to use: up to SETTLE_BUDGET_MS
 * between frames (less when the next frame is near), up to LONG_IDLE_BUDGET_MS when no frame is
 * due. Without requestIdleCallback, a little time just after a frame.
 */
const spareTime = () =>
  new Promise((r) => {
    if (window.requestIdleCallback)
      requestIdleCallback(
        (d) => {
          const left = d.timeRemaining();
          r(left >= LONG_IDLE_MS ? LONG_IDLE_BUDGET_MS : Math.min(SETTLE_BUDGET_MS, left));
        },
        { timeout: 100 },
      );
    else requestAnimationFrame(() => setTimeout(() => r(SETTLE_BUDGET_MS / 2)));
  });

/** Thick static walls whose inner faces follow the glass, with rounded base corners. */
function walls() {
  const T = 60;
  const opts = { isStatic: true, friction: 0.05, restitution: 0.1 };
  const top = -400;
  const h = INNER.bottom - top;
  const list = [
    Bodies.rectangle(INNER.left - T / 2, top + h / 2, T, h, opts),
    Bodies.rectangle(INNER.right + T / 2, top + h / 2, T, h, opts),
    Bodies.rectangle(VIEW_W / 2, INNER.bottom + T / 2, VIEW_W + 2 * T, T, opts),
  ];
  const c = INNER.corner;
  const cy = INNER.bottom - c;
  const SEG = 5;
  const len = 2 * c * Math.tan(Math.PI / 4 / SEG) + 2;
  // Left corner sweeps from straight down to straight left; right corner from right to down.
  for (const [cx, from] of [
    [INNER.left + c, Math.PI / 2],
    [INNER.right - c, 0],
  ]) {
    for (let k = 0; k < SEG; k++) {
      const a = from + ((k + 0.5) / SEG) * (Math.PI / 2);
      list.push(Bodies.rectangle(cx + Math.cos(a) * (c + T / 2), cy + Math.sin(a) * (c + T / 2), len, T, { ...opts, angle: a + Math.PI / 2 }));
    }
  }
  return list;
}

/** Any CSS color to [r, g, b], via a 2D context's color parser. */
function rgbOf(color, probe) {
  probe.fillStyle = '#000';
  probe.fillStyle = color;
  const hex = String(probe.fillStyle);
  if (hex.startsWith('#') && hex.length === 7) return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const m = hex.match(/\d+(\.\d+)?/g);
  return m ? m.slice(0, 3).map(Number) : [128, 128, 128];
}
const rgb = (c, k = 1) => `rgb(${c.map((v) => Math.round(v * k)).join(',')})`;

export function createJarSim(canvas) {
  const engine = Engine.create({ enableSleeping: true });
  engine.positionIterations = 8;
  Composite.add(engine.world, walls());

  const ctx = canvas.getContext('2d');
  const clip = new Path2D(BODY_PATH);
  const marbles = []; // { body, g, r, fadeFrom }
  let sprites = {};
  let colors = {};
  let scale = 1;
  let dpr = 1;
  let raf = 0;
  let running = false;
  let paused = false;
  let destroyed = false;
  let fillId = 0;
  let quietFrames = 0;
  let kickAt = 0;
  let lastT = 0;

  function readColors() {
    const css = getComputedStyle(document.documentElement);
    const probe = document.createElement('canvas').getContext('2d');
    colors = Object.fromEntries(MARBLE_GROUPS.map((g) => [g.id, rgbOf(css.getPropertyValue(`--marble-${g.id}`).trim() || '#888', probe)]));
  }

  /** One sprite per color: radial gradient with a soft top-left highlight and a darker rim. */
  function buildSprites() {
    const k = scale * dpr;
    const px = Math.max(4, Math.ceil(MARBLE_R * 1.05 * 2 * k) + 2);
    const R = (px - 2) / 2;
    const c = px / 2;
    sprites = {};
    for (const g of MARBLE_GROUPS) {
      const base = colors[g.id];
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = px;
      const s = sprite.getContext('2d');
      // Same gradient as the SVG marbles: centre at (0.36, 0.3) of the box, radius 0.78 of it.
      const fx = c - 0.28 * R;
      const fy = c - 0.4 * R;
      const grad = s.createRadialGradient(fx, fy, 0, fx, fy, 1.56 * R);
      grad.addColorStop(0, 'rgba(255,255,255,0.9)');
      grad.addColorStop(0.22, rgb(base));
      grad.addColorStop(0.82, rgb(base));
      grad.addColorStop(1, rgb(base, 0.62));
      const line = Math.max(0.6, 0.8 * k);
      s.beginPath();
      s.arc(c, c, R - line / 2, 0, Math.PI * 2);
      s.fillStyle = grad;
      s.fill();
      s.lineWidth = line;
      s.strokeStyle = rgb(base, 0.6);
      s.stroke();
      sprites[g.id] = { canvas: sprite, pad: px / (2 * R) };
    }
  }

  readColors();

  function draw(now = performance.now()) {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const k = scale * dpr;
    ctx.setTransform(k, 0, 0, k, 0, 0);
    ctx.save();
    ctx.clip(clip);
    for (const m of marbles) {
      const sp = sprites[m.g];
      if (!sp) continue;
      ctx.globalAlpha = m.fadeFrom ? Math.max(0, 1 - (now - m.fadeFrom) / FADE_MS) : 1;
      const rr = m.r * sp.pad;
      const { x, y } = m.body.position;
      ctx.drawImage(sp.canvas, x - rr, y - rr, rr * 2, rr * 2);
    }
    ctx.restore();
    ctx.globalAlpha = 1;
  }

  function addMarble(x, y, g, rand) {
    const r = MARBLE_R * (0.95 + rand() * 0.1);
    const body = Bodies.circle(x, y, r, MARBLE, 16);
    Composite.add(engine.world, body);
    const m = { body, g, r, fadeFrom: 0 };
    marbles.push(m);
    return m;
  }

  /** Past the cap, the oldest marbles fade out; the saved total is untouched. */
  function trim() {
    const live = marbles.filter((m) => !m.fadeFrom);
    let extra = live.length - JAR_VISIBLE_MAX;
    const now = performance.now();
    for (const m of live) {
      if (extra <= 0) break;
      m.fadeFrom = now;
      extra--;
    }
  }

  function schedule() {
    if (!raf && !paused && !destroyed) raf = requestAnimationFrame(frame);
  }

  function kick() {
    kickAt = performance.now();
    quietFrames = 0;
    running = true;
    schedule();
  }

  function frame(t) {
    raf = 0;
    if (paused || destroyed) return;
    const dt = lastT ? t - lastT : STEP_MS;
    lastT = t;
    const steps = dt > 26 ? 2 : 1; // catch up a little after a slow frame, never more
    for (let i = 0; i < steps; i++) Engine.update(engine, STEP_MS);

    const now = performance.now();
    let fading = false;
    for (let i = marbles.length - 1; i >= 0; i--) {
      const m = marbles[i];
      if (!m.fadeFrom) continue;
      if (now - m.fadeFrom >= FADE_MS) {
        Composite.remove(engine.world, m.body);
        marbles.splice(i, 1);
      } else fading = true;
    }
    draw(now);

    const still = !fading && marbles.every((m) => m.body.isSleeping || (m.body.speed < 0.06 && Math.abs(m.body.angularVelocity) < 0.01));
    quietFrames = still ? quietFrames + 1 : 0;
    if (quietFrames > 30 || now - kickAt > MAX_RUN_MS) {
      running = false;
      lastT = 0;
      return;
    }
    schedule();
  }

  return {
    /** Sizes the canvas to its box (and the sprites to match), then redraws. */
    resize() {
      const rect = canvas.getBoundingClientRect();
      if (!rect.width) return;
      dpr = Math.min(2, window.devicePixelRatio || 1);
      scale = rect.width / VIEW_W;
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
      buildSprites();
      draw();
    },

    /** Re-reads the marble colors (after a theme change) and redraws. */
    recolor() {
      readColors();
      buildSprites();
      draw();
    },

    /** Fills the jar with these marbles (group ids) and pre-steps them until they have settled. */
    async fill(ids, seed) {
      const id = ++fillId;
      // Each wait for spare time lets other code run: stop if the jar was destroyed or a newer
      // fill started meanwhile, so an old fill never steps a cleared engine.
      const stale = () => destroyed || id !== fillId;
      for (const m of marbles) Composite.remove(engine.world, m.body);
      marbles.length = 0;
      const rand = rng(seed);
      const slots = packedSlots(MARBLE_R * 1.06, -400);
      // Add the marbles, then settle them, in spare time between frames: at least one marble or
      // step per chunk, more while time is left (about 10 steps at normal speed, 1 or 2 on a slow
      // CPU). The still jar shows until this is done.
      let added = 0;
      while (added < ids.length) {
        const budget = await spareTime();
        if (stale()) return false;
        const until = performance.now() + budget;
        do {
          const [x, y] = slots[added];
          addMarble(x + (rand() - 0.5) * 3, y, ids[added], rand);
          added++;
        } while (added < ids.length && performance.now() < until);
      }
      let done = 0;
      while (done < SETTLE_STEPS) {
        const budget = await spareTime();
        if (stale()) return false;
        const until = performance.now() + budget;
        do {
          Engine.update(engine, STEP_MS);
          done++;
        } while (done < SETTLE_STEPS && performance.now() < until);
      }
      for (const m of marbles) {
        Body.setVelocity(m.body, { x: 0, y: 0 });
        Body.setAngularVelocity(m.body, 0);
      }
      draw();
      return true;
    },

    /** One new marble falls in through the neck. */
    drop(g) {
      if (destroyed) return;
      const m = addMarble(150 + (Math.random() - 0.5) * 50, 14, g, Math.random);
      Body.setVelocity(m.body, { x: (Math.random() - 0.5) * 1.2, y: 2 });
      trim();
      kick();
    },

    /** A gentle shake: every marble gets a small random hop. */
    shake() {
      if (destroyed) return;
      for (const m of marbles) {
        Sleeping.set(m.body, false);
        Body.setVelocity(m.body, { x: (Math.random() - 0.5) * 3, y: -1.5 - Math.random() * 3.5 });
      }
      kick();
    },

    setPaused(p) {
      paused = p;
      if (p) {
        if (raf) cancelAnimationFrame(raf);
        raf = 0;
        lastT = 0;
      } else if (running) {
        schedule();
      }
    },

    get count() {
      return marbles.length;
    },

    destroy() {
      destroyed = true;
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      Composite.clear(engine.world, false);
      Engine.clear(engine);
      marbles.length = 0;
      sprites = {};
    },
  };
}
