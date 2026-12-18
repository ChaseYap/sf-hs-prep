// Review screenshots of the redesign (Edge via playwright-core): every main screen at 375, 768 and
// 1440 px wide, the hover states (custom cursor, card light, magnetic button, link underline,
// answer choice) and a screen change caught mid-transition. Saved in screenshots/final/.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/shots.mjs [light|dark]  (in another; light by default)
//
// Uses seven weeks of made-up progress (scripts/seedProgress.mjs) in a test browser only.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { richProgress } from './seedProgress.mjs';
// Deprecation notices printed by three.js and Rapier themselves (library code, not ours).
const LIB_NOTICES = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;

const URL = process.env.SMOKE_URL || 'http://localhost:4173/?dev=1';
const THEME = process.argv[2] || 'light';
const OUT = 'screenshots/final';
fs.mkdirSync(OUT, { recursive: true });
const SEED = JSON.stringify(richProgress());
const problems = [];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
async function open(viewport, { touch = false } = {}) {
  const context = await browser.newContext({ viewport, hasTouch: touch, isMobile: touch, deviceScaleFactor: touch ? 2 : 1 });
  await context.addInitScript(
    ([t, p]) => {
      localStorage.setItem('sfprep_theme', t);
      localStorage.setItem('sfprep_progress_v1', p);
    },
    [THEME, SEED],
  );
  const page = await context.newPage();
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !LIB_NOTICES.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  await page.goto(URL);
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  return { context, page };
}
const nav = async (page, name) => {
  const button = page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true });
  await button.click();
  await page.waitForFunction((el) => el.getAttribute('aria-current') === 'page', await button.elementHandle());
};
const save = async (page, name, opts = {}) => {
  await page.screenshot({ path: `${OUT}/${name}-${THEME}.png`, ...opts });
  console.log(`saved ${OUT}/${name}-${THEME}.png`);
};

/** Home's desk has taken over and come to rest, or (no live scene) the still is up. */
async function settled(page) {
  await page.locator('.hero-stage').waitFor();
  await page.waitForSelector('.hero-stage[data-frameloop="demand"]', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(400);
}

const SCREENS = [
  ['home', null],
  ['practice', 'Practice'],
  ['sprint', 'Sprint'],
  ['custom-test', 'Custom test'],
  ['full-test', 'Full test'],
  ['progress', 'Progress'],
  ['import', 'Import'],
];
const SIZES = [
  ['375', { width: 375, height: 812 }, true],
  ['768', { width: 768, height: 1024 }, true],
  ['1440', { width: 1440, height: 900 }, false],
];

for (const [size, viewport, touch] of SIZES) {
  const { context, page } = await open(viewport, { touch });
  // Home: wait for the 3D desk to take over and settle (or the still, on the 375 phone context).
  await settled(page);
  for (const [name, button] of SCREENS) {
    if (button) {
      await page.evaluate(() => window.scrollTo(0, 0));
      if (touch) await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: button, exact: true }).scrollIntoViewIfNeeded();
      await nav(page, button);
      await page.waitForTimeout(700);
    }
    // A screenshot never shows the pointer: hide the custom one too (it would sit where Playwright
    // last left the mouse).
    await page.evaluate(() => document.querySelector('.cursor-root')?.style.setProperty('display', 'none'));
    // Whole-page shots grow the window to the page's height: Playwright's fullPage capture leaves
    // out SVG charts whose fade-in ran on screen (a capture-only glitch, see screens.mjs).
    if (name !== 'home') {
      await page.setViewportSize({ width: viewport.width, height: await page.evaluate(() => document.documentElement.scrollHeight) });
      await page.waitForTimeout(300);
    }
    await save(page, `${name}-${size}`);
    await page.setViewportSize(viewport);
  }
  await context.close();
}

// ---- hover states, 1440 wide
{
  const { context, page } = await open({ width: 1440, height: 900 });
  await settled(page);
  // The desk: the "Push" disc while moving, then the piece's screen named beside the cursor.
  const stage = await page.locator('.hero-stage').boundingBox();
  await page.mouse.move(stage.x + 10, stage.y + stage.height - 10);
  await page.mouse.move(stage.x + stage.width * 0.3, stage.y + stage.height * 0.75, { steps: 10 });
  await page.waitForTimeout(60);
  await save(page, 'hover-desk-push', { clip: { x: stage.x, y: stage.y, width: stage.width, height: stage.height } });
  const chart = await page.evaluate(() => window.__heroDesk?.().find((d) => d && d.kind === 'chart') ?? null);
  if (chart) {
    await page.mouse.move(chart.sx, chart.sy, { steps: 12 });
    await page.waitForTimeout(800);
    await save(page, 'hover-desk-named', { clip: { x: stage.x, y: stage.y, width: stage.width, height: stage.height + 120 } });
  }
  await page.mouse.move(stage.x + stage.width / 2, stage.y - 100);

  const card = page.locator('main button[data-cursor-label="Start"]').first();
  await card.scrollIntoViewIfNeeded();
  await page.waitForTimeout(900);
  const cb = await card.boundingBox();
  await page.mouse.move(cb.x + cb.width * 0.3, cb.y + cb.height * 0.4, { steps: 10 });
  await page.waitForTimeout(450);
  await save(page, 'hover-track-row', { clip: { x: cb.x - 40, y: cb.y - 60, width: cb.width + 80, height: cb.height * 2 + 120 } });

  const link = page.getByRole('button', { name: 'See all progress' });
  if (await link.count()) {
    await link.scrollIntoViewIfNeeded();
    const lb = await link.boundingBox();
    await page.mouse.move(lb.x + lb.width / 2, lb.y + lb.height / 2, { steps: 6 });
    await page.waitForTimeout(400);
    await save(page, 'hover-link-underline', { clip: { x: lb.x - 60, y: lb.y - 50, width: lb.width + 120, height: lb.height + 100 } });
  }

  await page.evaluate(() => window.scrollTo(0, 0));
  await nav(page, 'Sprint');
  await page.waitForTimeout(600);
  const start = page.getByRole('button', { name: 'Start the sprint' });
  const sb = await start.boundingBox();
  // Approach from 60 px below and to the right: the button leans toward the pointer.
  await page.mouse.move(sb.x + sb.width + 50, sb.y + sb.height + 40, { steps: 6 });
  await page.waitForTimeout(500);
  await save(page, 'hover-magnetic-button', { clip: { x: sb.x - 60, y: sb.y - 60, width: sb.width + 200, height: sb.height + 160 } });

  await nav(page, 'Practice');
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
  const option = page.locator('[data-option="1"]');
  const ob = await option.boundingBox();
  await page.mouse.move(ob.x + ob.width * 0.5, ob.y + ob.height / 2, { steps: 8 });
  await page.waitForTimeout(400);
  await save(page, 'hover-answer-choice', { clip: { x: ob.x - 30, y: ob.y - 100, width: ob.width + 60, height: ob.height * 3 + 140 } });

  // A screen change caught 120 ms in: the old screen fading out, the new one rising in.
  await page.mouse.move(1430, 890);
  const sprint = page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Progress', exact: true });
  const nb = await sprint.boundingBox();
  await page.mouse.click(nb.x + nb.width / 2, nb.y + nb.height / 2);
  await page.waitForTimeout(120);
  await save(page, 'transition-mid');
  await context.close();
}

await browser.close();
console.log(problems.length ? `console problems:\n  ${problems.join('\n  ')}` : 'console: no errors or warnings');
process.exitCode = problems.length ? 1 : 0;
