// Frame times for Home's 3D marble jar (Edge via playwright-core), at normal speed and under CPU
// throttling. For 10 s the mouse circles over the jar and the page scrolls down and back with the
// wheel (Lenis), while the page records every frame interval, long tasks, and each quality step the
// scene takes (canvas data-tier / data-shadows / data-moving, written by JarScene).
//
//   npm run build && npm run preview       (in one terminal)
//   node scripts/fps3d.mjs                 (in another; FPS3D_RATES=1,4 by default)
//
// Also checks: how long the poured marbles take to settle at each rate (fixed 1/60 s physics steps
// should make it the same), every marble still inside the jar, a phone with touch (no custom cursor,
// 12 moving marbles), and reduced motion (the still image, no 3D code downloaded).
//
// Headless Edge draws frames as fast as it can, not at a screen's 60 Hz, so "fps" is the uncapped
// rate; the number that matters for a 60 Hz screen is the p95 frame time against 16.7 ms.
// Runs with its own made-up progress in a test browser; never touches a real profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const RATES = (process.env.FPS3D_RATES || '1,4').split(',').map(Number);
const OUT = process.env.FPS3D_OUT || 'screenshots/fps3d-report.txt';
const SECONDS = 10;
// FPS3D_DEVICE=celeron: a budget Chromebook (1366x768, 4 cores, 8 GB) and only the throttled run.
// Pair it with FPS3D_RATES=5: a Celeron N4120/N5100 is roughly 3 to 4x slower per core than a
// current desktop CPU.
const CELERON = process.env.FPS3D_DEVICE === 'celeron';
const VIEW = CELERON ? { width: 1366, height: 768 } : { width: 1440, height: 900 };
const device = () => {
  Object.defineProperty(navigator, 'hardwareConcurrency', { get: () => 4 });
  Object.defineProperty(navigator, 'deviceMemory', { get: () => 8 });
};

// A long-time user: 400 marbles, so the hero draws its full 160 (130 resting, 30 moving).
const MARBLES = { 'Verbal Skills': 84, 'Quantitative Skills': 54, Reading: 36, Mathematics: 72, Language: 78, 'Star Reading: Vocab in Context': 24, 'Star Math: Algebra & Functions': 18, 'Star Reading: Inference & Craft': 12, 'Star Math: Geometry & Data': 18 };
const seed = (marbles) => {
  localStorage.setItem('sfprep_progress_v1', JSON.stringify({ version: 1, goal: 30, days: {}, sessions: [], marbles }));
};

const lines = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};
const pct = (arr, p) => {
  const s = [...arr].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))];
};
const fmt = (n, d = 1) => n.toFixed(d);
let failures = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failures++;
  log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
};

const browser = await chromium.launch({ channel: 'msedge', headless: true });

/** Settled = every moving marble asleep. Returns ms from the 3D jar taking over, and the bodies. */
async function settleTime(page, limit = 15000) {
  const t0 = Date.now();
  while (Date.now() - t0 < limit) {
    const bodies = await page.evaluate(() => window.__heroJar?.() || null);
    if (bodies && bodies.length && bodies.every((b) => b.sleeping || !b.dynamic)) return { ms: Date.now() - t0, bodies };
    await page.waitForTimeout(100);
  }
  return { ms: null, bodies: await page.evaluate(() => window.__heroJar?.() || null) };
}
const inside = (b) => Math.hypot(b.x, b.z) < 0.95 && b.y > -0.05 && b.y < 2.6;

const summary = [];
for (const rate of RATES) {
  log(`\n=== CPU throttle ${rate}x, ${VIEW.width}x${VIEW.height}${CELERON ? ', Celeron-class Chromebook (4 cores)' : ''}, 400 marbles (160 drawn) ===`);
  const context = await browser.newContext({ viewport: VIEW });
  if (CELERON) await context.addInitScript(device);
  await context.addInitScript(seed, MARBLES);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  // ?dev=1 only exposes the marble positions (window.__heroJar) for the settle check below.
  await page.goto(`${URL}?dev=1`);
  const loadStart = Date.now();
  await page.locator('main [data-jar="physics"]').waitFor({ timeout: 60000 });
  const readyMs = Date.now() - loadStart;
  const pour = await settleTime(page);
  check(`pour settles (all ${pour.bodies?.length ?? '?'} moving marbles asleep)`, pour.ms !== null, pour.ms === null ? 'not settled in 15 s' : `${pour.ms} ms after the 3D jar took over`);
  check('every marble is inside the jar after the pour', !!pour.bodies && pour.bodies.every(inside));

  const box = await page.locator('main [data-jar="physics"]').boundingBox();
  await page.evaluate(() => {
    const c = document.querySelector('main [data-jar="physics"] canvas');
    window.__q = [{ t: 0, tier: c.dataset.tier, shadows: c.dataset.shadows, moving: c.dataset.moving }];
    const t0 = performance.now();
    new MutationObserver(() => window.__q.push({ t: Math.round(performance.now() - t0), tier: c.dataset.tier, shadows: c.dataset.shadows, moving: c.dataset.moving })).observe(c, { attributes: true, attributeFilter: ['data-tier', 'data-shadows', 'data-moving'] });
    window.__ft = [];
    window.__long = [];
    window.__ftOn = true;
    let last = performance.now();
    const tick = (t) => {
      window.__ft.push(t - last);
      last = t;
      if (window.__ftOn) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    new PerformanceObserver((list) => list.getEntries().forEach((e) => window.__long.push(Math.round(e.duration)))).observe({ type: 'longtask' });
  });

  // 10 s: circle the pointer over the jar; every 1.2 s scroll the page 260 px down or back up.
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height * 0.62;
  const r = box.width * 0.3;
  const start = Date.now();
  let nextScroll = 1200;
  let down = true;
  while (Date.now() - start < SECONDS * 1000) {
    const t = (Date.now() - start) / 1000;
    await page.mouse.move(cx + Math.cos(t * 3.1) * r, cy + Math.sin(t * 4.3) * r * 0.55);
    if (Date.now() - start > nextScroll) {
      await page.mouse.wheel(0, down ? 260 : -260);
      down = !down;
      nextScroll += 1200;
    }
  }
  const run = await page.evaluate(() => {
    window.__ftOn = false;
    return { ft: window.__ft.slice(2), long: window.__long, quality: window.__q };
  });
  const total = run.ft.reduce((a, b) => a + b, 0);
  const avgFps = (run.ft.length / total) * 1000;
  const p95 = pct(run.ft, 95);
  const p99 = pct(run.ft, 99);
  const over = run.ft.filter((d) => d > 1000 / 60 + 0.5).length;
  log(`frames ${run.ft.length} in ${fmt(total / 1000, 2)} s: average ${fmt(avgFps)} fps (uncapped), p95 ${fmt(p95, 2)} ms, p99 ${fmt(p99, 2)} ms, max ${fmt(Math.max(...run.ft), 1)} ms`);
  log(`frames over 16.7 ms: ${over} of ${run.ft.length} (${fmt((over / run.ft.length) * 100, 2)}%); long tasks: ${run.long.length}${run.long.length ? `, longest ${Math.max(...run.long)} ms` : ''}`);
  log(`quality: ${run.quality.map((q) => `${q.t} ms tier ${q.tier} shadows ${q.shadows} moving ${q.moving}`).join(' -> ')}`);
  log(`3D jar took over ${readyMs} ms after navigation started`);

  const state = await page.evaluate(() => ({ jar: document.querySelector('main [data-jar]')?.dataset.jar, hook: typeof window.__heroJar, y: Math.round(window.scrollY) }));
  log(`after the run: jar ${state.jar}, debug hook ${state.hook}, scrollY ${state.y}`);
  // After the run: stop, let everything settle again, and check nothing escaped.
  await page.mouse.move(5, 5);
  await page.mouse.wheel(0, -2000);
  const after = await settleTime(page);
  check('settles again after 10 s of pushing and scrolling', after.ms !== null, after.ms === null ? 'still moving after 15 s' : `${after.ms} ms`);
  const out = (after.bodies || []).filter((b) => !inside(b)).map((b) => `(${b.x.toFixed(2)}, ${b.y.toFixed(2)}, ${b.z.toFixed(2)})`);
  const moving = (after.bodies || []).filter((b) => b.dynamic && !b.sleeping).map((b) => `y ${b.y.toFixed(2)} at ${b.speed.toFixed(2)}/s`);
  check('no marble escaped the jar', !!after.bodies && out.length === 0, out.join(' '));
  if (moving.length) log(`      still moving: ${moving.slice(0, 6).join(', ')}`);
  check('no console errors or warnings', problems.length === 0, problems.slice(0, 3).join(' | '));
  summary.push({ rate, avgFps, p95, over, frames: run.ft.length, pourMs: pour.ms, quality: run.quality, long: run.long });
  await context.close();
}

// ---- phone with touch: no custom cursor, 12 moving marbles, still drawn in 3D
if (!CELERON) {
  log('\n=== phone 375x812, touch ===');
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await context.addInitScript(seed, MARBLES);
  const page = await context.newPage();
  await page.goto(`${URL}?dev=1`);
  await page.locator('main [data-jar="physics"]').waitFor({ timeout: 60000 });
  await settleTime(page);
  const s = await page.evaluate(() => {
    const c = document.querySelector('main [data-jar="physics"] canvas');
    return { cursor: document.querySelectorAll('.cursor').length, flag: 'customCursor' in document.documentElement.dataset, moving: c?.dataset.moving, tier: c?.dataset.tier, fine: matchMedia('(hover: hover) and (pointer: fine)').matches };
  });
  check('touch: no custom cursor, system cursor untouched', s.cursor === 0 && !s.flag && !s.fine, `cursor elements ${s.cursor}, fine pointer ${s.fine}`);
  check('touch: 12 moving marbles (mobile cap)', Number(s.moving) <= 12, `moving ${s.moving}, tier ${s.tier}`);
  await page.getByRole('button', { name: /^Shake the marble jar/ }).tap();
  await page.waitForTimeout(150);
  const awake = await page.evaluate(() => window.__heroJar().filter((b) => b.dynamic && !b.sleeping).length);
  check('touch: a tap on the jar shakes the marbles', awake > 0, `${awake} moving after the tap`);
  await context.close();
}

// ---- reduced motion: the still image only, no 3D or smooth-scroll code
if (!CELERON) {
  log('\n=== reduced motion ===');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(seed, MARBLES);
  const page = await context.newPage();
  await page.goto(URL);
  await page.getByRole('img', { name: /^Marble jar with/ }).waitFor();
  await page.waitForTimeout(4000);
  const s = await page.evaluate(() => ({
    canvas: document.querySelectorAll('main canvas').length,
    code: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /JarScene|rapier|smoothScroll|cursor/i.test(n)),
    lenis: document.documentElement.classList.contains('lenis'),
    cursor: document.querySelectorAll('.cursor').length,
  }));
  check('reduced motion: still image, no WebGL canvas', s.canvas === 0);
  check('reduced motion: no 3D, smooth-scroll or cursor code downloaded', s.code.length === 0, s.code.join(', '));
  check('reduced motion: no Lenis, no custom cursor', !s.lenis && s.cursor === 0);
  await context.close();
}

// ---- desktop: Lenis and the custom cursor are on
if (!CELERON) {
  log('\n=== desktop smooth scroll and cursor ===');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(seed, MARBLES);
  const page = await context.newPage();
  await page.goto(URL);
  await page.locator('main [data-jar="physics"]').waitFor({ timeout: 60000 });
  await page.mouse.move(300, 300);
  await page.mouse.move(320, 310);
  await page.waitForTimeout(400);
  const s = await page.evaluate(() => ({ lenis: document.documentElement.matches('.lenis[data-smooth-scroll="on"]'), flag: 'customCursor' in document.documentElement.dataset, cursor: document.querySelectorAll('.cursor').length }));
  check('desktop: Lenis smooth scroll is on', s.lenis);
  check('desktop: custom cursor drawn, system cursor hidden only after that', s.cursor === 1 && s.flag);
  await page.mouse.wheel(0, 400);
  const mid = await page.evaluate(() => window.scrollY);
  await page.waitForTimeout(1500);
  const end = await page.evaluate(() => window.scrollY);
  check('desktop: a wheel scroll glides (still moving right after, settles later)', mid < end && end > 300, `scrollY right after ${Math.round(mid)}, after 1.5 s ${Math.round(end)}`);
  await context.close();
}

await browser.close();

log('\n=== summary ===');
for (const s of summary) {
  const steps = s.quality.length > 1 ? s.quality.slice(1).map((q) => `tier ${q.tier}${q.shadows === 'false' ? ' (no shadows)' : ''} at ${(q.t / 1000).toFixed(1)} s`).join(', ') : 'no change';
  log(`${s.rate}x: ${fmt(s.avgFps)} fps average (uncapped), p95 ${fmt(s.p95, 2)} ms (${s.p95 <= 16.7 ? 'within' : 'over'} 16.7 ms), ${s.over} frames over 16.7 ms, pour settled in ${s.pourMs} ms, quality: ${steps}`);
}
log(failures ? `\n${failures} check(s) failed.` : '\nEvery check passes.');
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(`saved ${OUT}`);
process.exitCode = failures ? 1 : 0;
