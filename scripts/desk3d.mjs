// Home's 3D desk (components/hero) against interactive-3d-hero's "Check before shipping" list, in
// Edge via playwright-core. Needs ?dev=1 (or a dev build), where window.__heroDesk reports every
// piece: kind, position, speed, sleep state and where it is on screen.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/desk3d.mjs              (in another; DESK_URL defaults to http://localhost:4173/?dev=1)
//
// Desktop: the still shows first, the live scene takes over within 4 s, every piece lands inside
// the tray, the screen-only pieces are on screen, the scene settles to data-frameloop="demand",
// resting on a piece names its screen and a click opens it, the key works by keyboard, a sweep of
// the mouse pushes and everything settles again, and "Drop them again" re-drops.
// Phone: 12 pieces, no custom cursor, a tap names a piece and its chip opens the screen.
// Fallbacks: reduced motion, save-data, 2 GB memory and a software renderer show the still with no
// canvas and no scene code; a scene that loads after 4 s leaves the still up until asked; a scene
// that fails to load leaves the page working.
// Writes screenshots/desk3d-report.txt. Never enters or sends an API key.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const URL = process.env.DESK_URL || 'http://localhost:4173/?dev=1';
const OUT = 'screenshots/desk3d-report.txt';
const lines = [];
const log = (s = '') => {
  lines.push(s);
  console.log(s);
};
let failures = 0;
const check = (label, ok, detail = '') => {
  if (!ok) failures++;
  log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail ? `  [${detail}]` : ''}`);
};
const SCREEN_ONLY = ['timer', 'chart', 'sheet'];
const NAME = { timer: 'Sprint', chart: 'Progress', sheet: 'Full test' };

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(options = {}, init = null, launch = browser) {
  const context = await launch.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  if (init) await context.addInitScript(init);
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  const scene = [];
  page.on('request', (r) => /DeskScene/.test(r.url()) && scene.push(r.url()));
  return { context, page, problems, scene };
}
const desk = (page) => page.evaluate(() => window.__heroDesk?.() ?? null);
const stageAttr = (page, name) => page.locator('.hero-stage').getAttribute(name);
const waitDemand = async (page, ms) => {
  const t0 = Date.now();
  try {
    await page.waitForSelector('.hero-stage[data-frameloop="demand"]', { timeout: ms });
    return Date.now() - t0;
  } catch {
    return null;
  }
};
/** Pieces inside the tray: |x| within the half-width plus a margin, |z| within the depth, on the floor. */
const inTray = (b, halfW) => Math.abs(b.x) < halfW + 0.15 && Math.abs(b.z) < 1.85 && b.y > -0.1 && b.y < 2;

/** Rest the mouse on a piece of this kind: approach from the stage's edge, as a hand would. */
async function restOn(page, kind) {
  const box = await page.locator('.hero-stage').boundingBox();
  await page.mouse.move(box.x + 4, box.y + box.height - 4);
  for (let attempt = 0; attempt < 4; attempt++) {
    const b = (await desk(page)).find((d) => d && d.kind === kind);
    await page.mouse.move(b.sx, b.sy, { steps: 12 });
    await page.waitForTimeout(700);
    if ((await stageAttr(page, 'data-cursor')) === 'tag' && (await stageAttr(page, 'data-cursor-label')) === NAME[kind]) return true;
  }
  return false;
}

// ---------------------------------------------------------------- desktop
{
  log('=== Desktop 1440x900, mouse ===');
  const { context, page, problems } = await open();
  const t0 = Date.now();
  await page.goto(URL);
  const first = await page.evaluate(() => {
    const s = document.querySelector('.hero-stage');
    return { live: s?.dataset.live, canvas: !!s?.querySelector('canvas') };
  });
  check('The still shows first, with no canvas yet', first.live === 'false' && !first.canvas, JSON.stringify(first));
  await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 6000 }).catch(() => {});
  const liveMs = Date.now() - t0;
  check('The live scene takes over within 4 s', (await stageAttr(page, 'data-live')) === 'true' && liveMs < 4500, `${liveMs} ms`);
  const settleMs = await waitDemand(page, 20000);
  check('It settles: data-frameloop="demand"', settleMs !== null, settleMs !== null ? `${settleMs} ms after taking over` : 'never');
  // The settled live pile against the still it replaces: scaled to the same size, the average
  // difference per color channel. Seeded drops land the same way each time, so this stays small.
  const livePng = await page.locator('.hero-stage').screenshot();
  const diff = await page.evaluate(async (b64) => {
    const load = (src) => new Promise((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = src;
    });
    const still = [...document.querySelectorAll('.hero-stage img')].find((i) => i.offsetParent !== null);
    const pics = [await load(`data:image/png;base64,${b64}`), await load(still.currentSrc)];
    const [w, h] = [552, 276];
    const px = pics.map((img) => {
      const c = document.createElement('canvas');
      c.width = w;
      c.height = h;
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0, w, h);
      return ctx.getImageData(0, 0, w, h).data;
    });
    let sum = 0;
    for (let i = 0; i < px[0].length; i += 4) for (let k = 0; k < 3; k++) sum += Math.abs(px[0][i + k] - px[1][i + k]);
    return sum / ((px[0].length / 4) * 3 * 255);
  }, livePng.toString('base64'));
  check('The settled pile matches the still (no jump at the crossfade)', diff < 0.03, `${(diff * 100).toFixed(2)}% average difference`);
  let bodies = (await desk(page)).filter(Boolean);
  check('24 pieces on desktop', bodies.length === 24 && bodies.every((b) => b.on), `${bodies.length}`);
  const out = bodies.filter((b) => !inTray(b, 4.3));
  check('Every piece inside the tray', out.length === 0, out.map((b) => `${b.kind} ${b.x.toFixed(2)},${b.y.toFixed(2)},${b.z.toFixed(2)}`).join('; '));
  const box = await page.locator('.hero-stage').boundingBox();
  for (const kind of SCREEN_ONLY) {
    const b = bodies.find((d) => d.kind === kind);
    const inside = b.sx > box.x + 8 && b.sx < box.x + box.width - 8 && b.sy > box.y + 8 && b.sy < box.y + box.height - 8;
    check(`The ${kind} (${NAME[kind]}) is on screen`, inside, `${Math.round(b.sx - box.x)},${Math.round(b.sy - box.y)} in ${Math.round(box.width)}x${Math.round(box.height)}`);
  }

  // Resting names, a click opens.
  const named = await restOn(page, 'chart');
  check('Custom cursor on with a mouse', (await page.evaluate(() => document.documentElement.dataset.cursor)) === 'on');
  check('Resting on the bar chart names it "Progress"', named, `${await stageAttr(page, 'data-cursor')} / ${await stageAttr(page, 'data-cursor-label')}`);
  const keyLit = await page.locator('.hero-key button[data-on="true"]').textContent().catch(() => null);
  check('…and lights its entry in the key', keyLit?.startsWith('Progress'), keyLit ?? 'none');
  await page.mouse.down();
  await page.mouse.up();
  const toProgress = await page.getByRole('heading', { level: 1, name: /progress/i }).waitFor({ timeout: 4000 }).then(() => true, () => false);
  check('A click opens Progress', toProgress);
  await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Home', exact: true }).click();
  await page.waitForSelector('.hero-stage');

  // The key, by keyboard.
  await page.waitForSelector('.hero-key button');
  const sprintKey = page.locator('.hero-key button', { hasText: 'Sprint' });
  await sprintKey.focus();
  await page.keyboard.press('Enter');
  const toSprint = await page.getByRole('heading', { level: 1, name: /sprint/i }).waitFor({ timeout: 4000 }).then(() => true, () => false);
  check('The key opens Sprint by keyboard (Enter)', toSprint);
  await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Home', exact: true }).click();
  await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 8000 }).catch(() => {});
  await waitDemand(page, 20000);

  // Push: sweep across the pile, then leave.
  const b2 = await page.locator('.hero-stage').boundingBox();
  await page.mouse.move(b2.x + 5, b2.y + b2.height * 0.6);
  let fastest = 0;
  for (let i = 0; i <= 30; i++) {
    await page.mouse.move(b2.x + (b2.width * i) / 30, b2.y + b2.height * (0.55 + 0.1 * Math.sin(i / 3)));
    await page.waitForTimeout(30);
    if (i % 5 === 0) fastest = Math.max(fastest, ...(await desk(page)).filter(Boolean).map((d) => d.speed));
  }
  check('Sweeping the mouse pushes pieces', fastest > 0.3, `fastest ${fastest.toFixed(2)} u/s`);
  check('Calm pushing: nothing flung (under 15 u/s; the pusher moves at 6)', fastest < 15, `fastest ${fastest.toFixed(2)} u/s`);
  check('While the mouse is over it, the loop runs', (await stageAttr(page, 'data-frameloop')) === 'always');
  await page.mouse.move(b2.x + b2.width / 2, b2.y - 120);
  const after = await waitDemand(page, 15000);
  check('After the mouse leaves, it settles again', after !== null, after !== null ? `${after} ms` : 'never');
  bodies = (await desk(page)).filter(Boolean);
  check('Every piece still inside the tray', bodies.every((b) => inTray(b, 4.3)));

  // Drop again.
  await page.getByRole('button', { name: 'Drop them again' }).click();
  // The button sits on the stage: move off it, or the scene rightly keeps running for the mouse.
  await page.mouse.move(b2.x + b2.width / 2, b2.y - 120);
  await page.waitForTimeout(300);
  const moving = (await desk(page)).filter((d) => d && !d.sleeping).length;
  const again = await waitDemand(page, 20000);
  bodies = (await desk(page)).filter(Boolean);
  check('"Drop them again" drops and settles', moving > 10 && again !== null && bodies.every((b) => inTray(b, 4.3)), `${moving} moving, settled in ${again} ms`);
  check('No console errors (desktop)', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();
}

// ---------------------------------------------------------------- phone
{
  log('\n=== Phone 390x844, touch ===');
  const { context, page, problems } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  await page.goto(URL);
  await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 6000 }).catch(() => {});
  check('Live scene on the phone', (await stageAttr(page, 'data-live')) === 'true');
  await waitDemand(page, 20000);
  const bodies = (await desk(page)).filter(Boolean);
  check('12 pieces on the phone', bodies.length === 12, `${bodies.length}`);
  check('Every piece inside the narrow tray', bodies.every((b) => inTray(b, 2.3)));
  const kinds = new Set(bodies.map((b) => b.kind));
  check('One of everything on the phone', ['pencil', 'eraser', 'timer', 'card', 'sheet', 'book', 'chart'].every((k) => kinds.has(k)), [...kinds].join(','));
  check('No custom cursor on touch', (await page.evaluate(() => document.documentElement.dataset.cursor)) === undefined);
  await page.locator('.hero-stage').scrollIntoViewIfNeeded();
  await page.waitForTimeout(300);
  const timer = (await desk(page)).find((d) => d && d.kind === 'timer');
  await page.touchscreen.tap(timer.sx, timer.sy);
  const chip = page.locator('.hero-chip');
  const chipShown = await chip.waitFor({ timeout: 2000 }).then(() => true, () => false);
  const chipText = chipShown ? await chip.textContent() : '';
  check('A tap on the timer shows its chip', chipShown && /Sand timer: open Sprint/.test(chipText), chipText);
  if (chipShown) {
    await chip.tap();
    const toSprint = await page.getByRole('heading', { level: 1, name: /sprint/i }).waitFor({ timeout: 4000 }).then(() => true, () => false);
    check('Tapping the chip opens Sprint', toSprint);
  }
  check('No console errors (phone)', problems.length === 0, problems.slice(0, 3).join(' | '));
  await context.close();
}

// ---------------------------------------------------------------- fallbacks
async function stillOnly(label, options, init, launch) {
  const { context, page, scene } = await open(options, init, launch);
  await page.goto(URL);
  await page.getByRole('heading', { level: 1 }).waitFor();
  await page.waitForTimeout(3000);
  const state = await page.evaluate(() => {
    const s = document.querySelector('.hero-stage');
    const img = [...s.querySelectorAll('img')].find((i) => i.offsetParent !== null);
    return { canvas: !!s.querySelector('canvas'), still: !!img && img.complete && img.naturalWidth > 0 };
  });
  check(label, !state.canvas && state.still && scene.length === 0, `canvas ${state.canvas}, still ${state.still}, scene code ${scene.length ? 'loaded' : 'not loaded'}`);
  await context.close();
}

log('\n=== Fallbacks ===');
await stillOnly('Reduced motion: the still only', { reducedMotion: 'reduce' });
await stillOnly('Save-data: the still only', {}, () => Object.defineProperty(navigator, 'connection', { get: () => ({ saveData: true }) }));
await stillOnly('2 GB of memory: the still only', {}, () => Object.defineProperty(navigator, 'deviceMemory', { get: () => 2 }));
{
  const soft = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--use-gl=angle', '--disable-gpu'] });
  const p = await soft.newPage();
  const renderer = await p.evaluate(() => {
    const gl = document.createElement('canvas').getContext('webgl2') || document.createElement('canvas').getContext('webgl');
    if (!gl) return 'no WebGL';
    const i = gl.getExtension('WEBGL_debug_renderer_info');
    return i ? gl.getParameter(i.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  await p.close();
  log(`      (software browser reports: ${renderer})`);
  await stillOnly('Software WebGL (SwiftShader): the still only', {}, null, soft);
  await soft.close();
}

{
  // Late: the scene's code arrives after 5 s.
  const { context, page } = await open();
  await page.route(/DeskScene/, async (route) => {
    await new Promise((r) => setTimeout(r, 5000));
    await route.continue();
  });
  await page.goto(URL);
  await page.waitForTimeout(8000);
  const late = await page.evaluate(() => ({
    live: document.querySelector('.hero-stage').dataset.live,
    canvas: !!document.querySelector('.hero-stage canvas'),
    drop: !!document.querySelector('.hero-drop'),
  }));
  check('Arriving after 4 s: the still stays, with "Drop them again"', late.live === 'false' && !late.canvas && late.drop, JSON.stringify(late));
  await page.getByRole('button', { name: 'Drop them again' }).click();
  const started = await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 8000 }).then(() => true, () => false);
  check('…and "Drop them again" starts it on request', started);
  await context.close();
}
{
  // Broken: the scene's code fails to load.
  const { context, page, problems } = await open();
  await page.route(/DeskScene/, (route) => route.abort());
  await page.goto(URL);
  await page.waitForTimeout(4000);
  const state = await page.evaluate(() => ({
    canvas: !!document.querySelector('.hero-stage canvas'),
    still: [...document.querySelectorAll('.hero-stage img')].some((i) => i.offsetParent !== null && i.complete),
  }));
  await page.getByRole('button', { name: 'Start practicing' }).click();
  const works = await page.getByRole('heading', { level: 1, name: /practice/i }).waitFor({ timeout: 4000 }).then(() => true, () => false);
  check('Scene fails to load: the still stays and the page works', !state.canvas && state.still && works, `${JSON.stringify(state)}, Start practicing ${works ? 'works' : 'broken'}, ${problems.length} console errors (the blocked request)`);
  await context.close();
}

await browser.close();
log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}`);
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
process.exitCode = failures ? 1 : 0;
