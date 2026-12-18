// Frame times for Home's 3D desk (Edge via playwright-core), at normal speed and under CPU
// throttling. For 10 s the mouse sweeps across the desk, pushing the pieces, and the page scrolls
// down and back with the wheel (Lenis), while the page records every frame interval, long tasks,
// and each quality step the scene takes (the stage's data-tier, written by DeskScene).
//
//   npm run build && npm run preview       (in one terminal)
//   node scripts/fps3d.mjs                 (in another; FPS3D_RATES=1,4 by default)
//
// Also records LCP, checks the drop settles (data-frameloop="demand") with every piece still in
// the tray, a phone with touch (no custom cursor, 12 pieces), and reduced motion (the still only,
// no 3D code downloaded).
//
// Headless Edge draws frames as fast as it can, not at a screen's 60 Hz, so "fps" is the uncapped
// rate; the number that matters for a 60 Hz screen is the p95 frame time against 16.7 ms.
// Runs with its own made-up progress in a test browser; never touches a real profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { richProgress } from './seedProgress.mjs';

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
  Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 4 });
  Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 });
};
// Deprecation notices printed by three.js and Rapier themselves (library code, not ours).
const LIB_NOTICES = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;
const PROGRESS = JSON.stringify(richProgress());
const seed = (p) => localStorage.setItem('sfprep_progress_v1', p);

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

const desk = (page) => page.evaluate(() => window.__heroDesk?.() ?? null);
/** ms until the scene settles to data-frameloop="demand", or null. */
const waitDemand = async (page, ms = 20000) => {
  const t0 = Date.now();
  try {
    await page.waitForSelector('main .hero-stage[data-frameloop="demand"]', { timeout: ms });
    return Date.now() - t0;
  } catch {
    return null;
  }
};
/** Pieces inside the tray: |x| within the half-width plus a margin, |z| within the depth, on the floor. */
const inTray = (b, halfW) => Math.abs(b.x) < halfW + 0.15 && Math.abs(b.z) < 1.85 && b.y > -0.1 && b.y < 2;
/** "live" once drawn; "late" if the scene was too slow and the still stayed with "Drop them again". */
const heroState = (page) =>
  page
    .waitForFunction(
      () => {
        const st = document.querySelector('main .hero-stage');
        if (st?.dataset.live === 'true') return 'live';
        return st?.querySelector('.hero-drop') ? 'late' : null;
      },
      null,
      { timeout: 60000 },
    )
    .then((h) => h.jsonValue());
const lcp = (page) =>
  page.evaluate(
    () =>
      new Promise((resolve) => {
        new PerformanceObserver((list) => {
          const e = list.getEntries().at(-1);
          const el = e.element;
          resolve({ ms: Math.round(e.startTime), el: el ? `${el.tagName.toLowerCase()}${el.className ? `.${String(el.className).split(' ')[0]}` : ''}` : '?' });
        }).observe({ type: 'largest-contentful-paint', buffered: true });
      }),
  );

const summary = [];
for (const rate of RATES) {
  log(`\n=== CPU throttle ${rate}x, ${VIEW.width}x${VIEW.height}${CELERON ? ', Celeron-class Chromebook (4 cores)' : ''} ===`);
  const context = await browser.newContext({ viewport: VIEW });
  if (CELERON) await context.addInitScript(device);
  await context.addInitScript(seed, PROGRESS);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !LIB_NOTICES.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  // ?dev=1 only exposes the piece positions (window.__heroDesk) for the checks below.
  const loadStart = Date.now();
  await page.goto(`${URL}?dev=1`);
  const first = await heroState(page);
  let readyMs = Date.now() - loadStart;
  const paint = await lcp(page);
  log(`LCP ${paint.ms} ms (${paint.el})`);
  if (first === 'late') {
    // By design: too slow to drop while she reads, so the still stays. Start it as she would.
    log(`the scene arrived late (${readyMs} ms), so the still stayed; pressing "Drop them again"`);
    await page.locator('main .hero-drop').click();
    await page.waitForSelector('main .hero-stage[data-live="true"]', { timeout: 60000 });
    readyMs = Date.now() - loadStart;
  }
  const settleMs = await waitDemand(page);
  const bodies = (await desk(page)) || [];
  check(`the drop settles (all ${bodies.length} pieces asleep)`, settleMs !== null, settleMs === null ? 'not settled in 20 s' : `${settleMs} ms after the scene took over`);
  check('every piece is inside the tray after the drop', bodies.length > 0 && bodies.every((b) => inTray(b, 4.3)));

  const box = await page.locator('main .hero-stage').boundingBox();
  await page.evaluate(() => {
    const st = document.querySelector('main .hero-stage');
    window.__q = [{ t: 0, tier: st.dataset.tier }];
    const t0 = performance.now();
    new MutationObserver(() => st.dataset.tier !== window.__q.at(-1).tier && window.__q.push({ t: Math.round(performance.now() - t0), tier: st.dataset.tier })).observe(st, { attributes: true, attributeFilter: ['data-tier'] });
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

  // 10 s: sweep the pointer through the pile; every 1.2 s scroll the page 260 px down or back up.
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height * 0.55;
  const rx = box.width * 0.32;
  const ry = box.height * 0.22;
  const start = Date.now();
  let nextScroll = 1200;
  let down = true;
  while (Date.now() - start < SECONDS * 1000) {
    const t = (Date.now() - start) / 1000;
    await page.mouse.move(cx + Math.cos(t * 1.7) * rx, cy + Math.sin(t * 2.3) * ry);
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
  log(`quality: ${run.quality.map((q) => `${q.t} ms tier ${q.tier}`).join(' -> ')}`);
  log(`3D desk took over ${readyMs} ms after navigation started`);

  // After the run: stop, scroll back, let everything settle again, and check nothing escaped.
  await page.mouse.move(5, 5);
  await page.mouse.wheel(0, -2000);
  const after = await waitDemand(page);
  const afterBodies = (await desk(page)) || [];
  check('settles again after 10 s of pushing and scrolling', after !== null, after === null ? 'still moving after 20 s' : `${after} ms`);
  const out = afterBodies.filter((b) => !inTray(b, 4.3)).map((b) => `${b.kind} (${b.x.toFixed(2)}, ${b.y.toFixed(2)}, ${b.z.toFixed(2)})`);
  check('no piece left the tray', afterBodies.length > 0 && out.length === 0, out.join(' '));
  check('no console errors or warnings', problems.length === 0, problems.slice(0, 3).join(' | '));
  summary.push({ rate, avgFps, p95, over, settleMs, late: first === 'late', lcp: paint.ms, quality: run.quality, pieces: afterBodies.length });
  await context.close();
}

// ---- phone with touch: no custom cursor, 12 pieces, still drawn in 3D
if (!CELERON) {
  log('\n=== phone 375x812, touch ===');
  const context = await browser.newContext({ viewport: { width: 375, height: 812 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 });
  await context.addInitScript(seed, PROGRESS);
  const page = await context.newPage();
  await page.goto(`${URL}?dev=1`);
  await page.waitForSelector('main .hero-stage[data-live="true"]', { timeout: 60000 });
  await waitDemand(page);
  const s = await page.evaluate(() => ({
    cursor: document.querySelectorAll('.cursor-root').length,
    flag: document.documentElement.dataset.cursor === 'on',
    fine: matchMedia('(hover: hover) and (pointer: fine)').matches,
    pieces: (window.__heroDesk?.() || []).length,
  }));
  check('touch: no custom cursor, system cursor untouched', s.cursor === 0 && !s.flag && !s.fine, `cursor elements ${s.cursor}, fine pointer ${s.fine}`);
  check('touch: 12 pieces (phone cap)', s.pieces === 12, `${s.pieces} pieces`);
  await context.close();
}

// ---- reduced motion: the still image only, no 3D, smooth-scroll or cursor code
if (!CELERON) {
  log('\n=== reduced motion ===');
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  await context.addInitScript(seed, PROGRESS);
  const page = await context.newPage();
  await page.goto(URL);
  await page.locator('main .hero-still').first().waitFor();
  await page.waitForTimeout(4000);
  const s = await page.evaluate(() => ({
    canvas: document.querySelectorAll('main canvas').length,
    code: performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /DeskScene|rapier|smoothScroll|cursor/i.test(n)),
    lenis: document.documentElement.classList.contains('lenis'),
    cursor: document.querySelectorAll('.cursor-root').length,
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
  await context.addInitScript(seed, PROGRESS);
  const page = await context.newPage();
  await page.goto(URL);
  await page.waitForSelector('main .hero-stage[data-live="true"]', { timeout: 60000 });
  await page.mouse.move(300, 300);
  await page.waitForTimeout(300);
  await page.mouse.move(320, 310);
  await page.waitForTimeout(400);
  const s = await page.evaluate(() => ({
    lenis: document.documentElement.matches('.lenis[data-smooth-scroll="on"]'),
    flag: document.documentElement.dataset.cursor === 'on',
    cursor: document.querySelectorAll('.cursor-root').length,
  }));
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
  const steps = s.quality.length > 1 ? s.quality.slice(1).map((q) => `tier ${q.tier} at ${(q.t / 1000).toFixed(1)} s`).join(', ') : 'no change';
  log(
    `${s.rate}x: ${fmt(s.avgFps)} fps average (uncapped), p95 ${fmt(s.p95, 2)} ms (${s.p95 <= 16.7 ? 'within' : 'over'} 16.7 ms), ${s.over} frames over 16.7 ms, LCP ${s.lcp} ms, ` +
      `${s.late ? 'scene late (still kept until "Drop them again"), ' : ''}drop settled in ${s.settleMs} ms, ${s.pieces} pieces, quality: ${steps}`,
  );
}
log(failures ? `\n${failures} check(s) failed.` : '\nEvery check passes.');
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync(OUT, lines.join('\n') + '\n');
console.log(`saved ${OUT}`);
process.exitCode = failures ? 1 : 0;
