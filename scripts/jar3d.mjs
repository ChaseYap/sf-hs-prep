// The marble jar beside Practice (components/jar), in Edge via playwright-core. Needs ?dev=1 (or a
// dev build), where window.__jar reports the scene (every marble in the jar's frame, the lid,
// the falls) and the dev HUD sets test counts (never saved).
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/jar3d.mjs               (in another; JAR_URL defaults to http://localhost:4173/?dev=1)
//
// Desktop: the jar goes live beside the question, open with its cap aside and a color key, clear
// of Netlify's badge; marbles
// dropped in all land inside the glass; a right answer's marble falls from the top of the window,
// hands over to the physics at the mouth and only then counts in the caption; a click screws the
// cap on; dragging turns the sealed jar and it rights itself, then opens again after a quiet
// spell; "Turn over" on the open jar seals it first; stirring (hover and the HUD's stir test)
// moves the marbles and none leave; the 40th marble seals the jar, the 41st brings a fresh one.
// Phone: the jar sits under the question beside its key, and a tap closes the lid.
// Fallbacks: reduced motion and a software renderer show the visit stats with no jar code.
// Writes screenshots/jar3d-report.txt. Never enters or sends an API key.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { JAR, MARBLE_R, innerRadiusAt } from '../src/lib/jar/jarShape.js';

const URL = process.env.JAR_URL || 'http://localhost:4173/?dev=1';
const OUT = 'screenshots/jar3d-report.txt';
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a', 'Enter'];
// Notices from three.js and Rapier's own code, not the app's.
const LIB = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;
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

/** Marbles outside the glass's cavity (with a little slack for contact). */
const outside = (marbles) =>
  marbles.filter((m) => m.y < JAR.yFloor + MARBLE_R - 0.04 || m.y > JAR.yRim + 0.05 || Math.hypot(m.x, m.z) > innerRadiusAt(m.y) - MARBLE_R + 0.04).length;

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open(options = {}, launch = browser) {
  const context = await launch.newContext({ viewport: { width: 1440, height: 900 }, ...options });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => m.type() === 'error' && !LIB.test(m.text()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));
  return { context, page, problems };
}
const loaded = (page, pattern) => page.evaluate((src) => performance.getEntriesByType('resource').some((r) => new RegExp(src).test(r.name)), pattern.source);
const state = (page) =>
  page.evaluate(() => {
    const j = window.__jar();
    return { ...j, marbles: j.marbles.map((m) => ({ x: m.x, y: m.y, z: m.z })) };
  });
const settled = (page, timeout = 20000) =>
  page.waitForFunction(() => { const j = window.__jar?.(); return j && j.resting && j.arrivals === 0 && !j.falling && j.entering === 0; }, null, { timeout }).then(() => true, () => false);
const lidIs = (page, lid, timeout = 6000) => page.waitForFunction((l) => window.__jar?.().lid === l, lid, { timeout }).then(() => true, () => false);

async function practice(page) {
  await page.goto(URL);
  await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Practice' }).click();
}
async function hudOpen(page) {
  await page.mouse.click(5, 300);
  for (const k of KONAMI) await page.keyboard.press(k);
  await page.locator('[data-jar-hud]').waitFor();
}
const hud = (page, text) => page.locator('[data-jar-hud] button', { hasText: text }).first().click();
const caption = (page) => page.locator('.jar-caption p').first().textContent();

// ------------------------------------------------------------------ desktop
{
  log('Desktop, 1440 x 900');
  const { context, page, problems } = await open();
  await practice(page);
  const live = await page.locator('.jar-stage[data-live="true"]').waitFor({ timeout: 15000 }).then(() => true, () => false);
  const stage = page.locator('.jar-stage');
  check('The jar goes live beside the question, in its own column', live && (await page.locator('.jar-rail .jar-stage').count()) === 1);
  const keys = await page.locator('.jar-key li').allTextContents();
  check('Open, with its cap aside, and a key naming the five HSPT subjects', (await stage.getAttribute('data-lid')) === 'open' && ['Verbal', 'Quantitative', 'Reading', 'Math', 'Language'].every((k) => keys.includes(k)), keys.join(', '));
  check('Over the open jar the cursor says "Close"', (await stage.getAttribute('data-cursor-label')) === 'Close');
  // Netlify's free plan pins a "Powered by Netlify" badge to the bottom-right corner (about 56 px
  // with its margin): nothing of the jar's column may reach into that strip.
  for (const [w, h] of [[1440, 900], [1366, 768]]) {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(300);
    const bottom = await page.locator('.jar-rail').evaluate((el) => Math.max(...[el, ...el.querySelectorAll('*')].map((c) => c.getBoundingClientRect().bottom)));
    check(`At ${w} x ${h} the jar's column stays above Netlify's badge`, bottom <= h - 60, `lowest edge ${Math.round(bottom)} of ${h}`);
  }
  await page.setViewportSize({ width: 1440, height: 900 });

  await hudOpen(page);
  for (let i = 0; i < 3; i++) {
    await hud(page, '+5');
    await page.waitForTimeout(150);
  }
  const rest15 = await settled(page);
  let s = await state(page);
  check('15 marbles dropped in at the mouth all land inside the glass and come to rest', rest15 && s.count === 15 && s.landed === 15 && outside(s.marbles) === 0 && s.escapes === 0, `${s.count} marbles, ${outside(s.marbles)} outside, ${s.escapes} caught by the safety net`);

  // One right answer: the marble falls from the top of the window.
  await hud(page, '+1');
  const overlay = page.locator('canvas[data-jar-fall]');
  const ys = [];
  let during = '';
  for (let i = 0; i < 5; i++) {
    await page.waitForTimeout(70);
    const f = await overlay.evaluate((c) => ({ vis: c.style.visibility, y: Number((c.style.transform.match(/,\s*(-?[\d.]+)px/) || [])[1]) }));
    if (f.vis === 'visible') ys.push(f.y);
    if (i === 1) during = await caption(page);
  }
  check('A right answer drops a marble from the top of the window, falling faster and faster', ys.length >= 3 && ys[0] < 80 && ys.every((y, i) => i === 0 || y > ys[i - 1]) && ys[2] - ys[1] > ys[1] - ys[0] - 2, ys.map(Math.round).join(' -> '));
  check('The caption waits while it falls', during === '15 of 40 in jar 1', during);
  await settled(page);
  s = await state(page);
  check('It hands over at the mouth, lands inside, and then counts', s.count === 16 && s.landed === 16 && s.falls === 1 && outside(s.marbles) === 0 && (await caption(page)) === '16 of 40 in jar 1' && (await overlay.evaluate((c) => c.style.visibility)) === 'hidden', `${s.count} marbles, ${s.falls} fell, caption "${await caption(page)}"`);

  // A click screws the cap on.
  const box = await stage.boundingBox();
  const mid = { x: box.x + box.width * 0.45, y: box.y + box.height * 0.5 };
  await page.mouse.click(mid.x, mid.y);
  const closing = await lidIs(page, 'closing', 1000);
  const t0 = Date.now();
  const sealed = await lidIs(page, 'sealed', 4000);
  check('A click on the open jar screws the cap on (about 1.6 s)', closing && sealed, `${Date.now() - t0} ms`);
  check('Sealed, the cursor says "Turn" and the button says "Open lid"', (await stage.getAttribute('data-cursor-label')) === 'Turn' && (await page.locator('.jar-rail').getByRole('button', { name: 'Open lid' }).count()) === 1);

  // Dragging turns it; the marbles stay in.
  await page.mouse.move(mid.x - 70, mid.y);
  await page.mouse.down();
  for (let i = 1; i <= 12; i++) await page.mouse.move(mid.x - 70 + i * 16, mid.y + i * 2);
  await page.waitForTimeout(500);
  s = await state(page);
  const tilt = s.tilt;
  await page.mouse.up();
  await page.mouse.move(40, 400);
  check('Dragging the sealed jar turns it over, marbles inside', tilt > 1.5 && outside(s.marbles) === 0, `turned ${tilt.toFixed(2)} rad, ${outside(s.marbles)} outside`);
  const righted = await page.waitForFunction(() => window.__jar().tilt < 0.02, null, { timeout: 6000 }).then(() => true, () => false);
  check('Let go, it rights itself', righted);
  const t1 = Date.now();
  const reopened = (await lidIs(page, 'opening', 8000)) && (await lidIs(page, 'open', 3000));
  check('Standing and left alone, it opens again after about 4 s', reopened && Date.now() - t1 > 2500, `${Date.now() - t1} ms after standing`);

  // "Turn over" on the open jar seals it first, then turns it.
  await page.locator('.jar-rail').getByRole('button', { name: 'Turn the jar over' }).click();
  const sealsFirst = await lidIs(page, 'closing', 1500);
  const turned = await page.waitForFunction(() => window.__jar().lid === 'sealed' && window.__jar().tilt > 2.5, null, { timeout: 6000 }).then(() => true, () => false);
  s = await state(page);
  check('"Turn over" on the open jar screws the cap on, then turns it upside down', sealsFirst && turned && outside(s.marbles) === 0, `tilt ${s.tilt.toFixed(2)}`);
  await page.waitForFunction(() => window.__jar().tilt < 0.02, null, { timeout: 8000 });
  // The keyboard: "Open lid".
  await page.locator('.jar-rail').getByRole('button', { name: 'Open lid' }).focus();
  await page.keyboard.press('Enter');
  check('"Open lid" by keyboard unscrews it', (await lidIs(page, 'opening', 1500)) && (await lidIs(page, 'open', 3000)));
  await settled(page);

  // Stirring: hovering moves the marbles; none leave, none climb out.
  let highest = -9;
  await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.66);
  for (let i = 0; i < 50; i++) {
    await page.mouse.move(box.x + box.width * (0.2 + 0.5 * Math.sin(i / 3) ** 2), box.y + box.height * (0.6 + 0.08 * Math.cos(i / 2)), { steps: 2 });
    if (i % 10 === 9) {
      const m = await state(page);
      highest = Math.max(highest, ...m.marbles.map((q) => q.y));
    }
  }
  s = await state(page);
  check('Hovering stirs the marbles: they move, none leave, none climb past the shoulder', !s.resting && outside(s.marbles) === 0 && highest < JAR.yShoulder, `highest ${highest.toFixed(2)} (shoulder ${JAR.yShoulder}), ${s.escapes} caught`);
  await page.mouse.move(40, 400);
  await hud(page, 'Stir test');
  await page.waitForTimeout(4400);
  const afterStir = await settled(page);
  s = await state(page);
  check('A hard four-second stir test: every marble stays inside and the pile settles again', afterStir && outside(s.marbles) === 0 && s.escapes === 0, `${s.escapes} caught by the safety net`);

  // A full jar seals itself; the next right answer brings a fresh one.
  for (let i = 0; i < 4; i++) {
    await hud(page, '+5');
    await page.waitForTimeout(120);
  }
  await settled(page);
  for (let i = 0; i < 4; i++) {
    await hud(page, '+1');
    await settled(page, 8000);
  }
  s = await state(page);
  const autoSeal = (await lidIs(page, 'closing', 3000)) && (await lidIs(page, 'sealed', 4000));
  check('The 40th marble lands and the jar seals itself', s.count === 40 && autoSeal && (await caption(page)) === 'Jar 1 is full', `${s.count} marbles, caption "${await caption(page)}"`);
  await page.waitForTimeout(5000);
  check('A full jar stays sealed', (await state(page)).lid === 'sealed');
  await hud(page, '+1');
  await page.waitForTimeout(300);
  const swapCaption = await caption(page);
  await page.waitForFunction(() => window.__jar().landed === 1 && window.__jar().count === 1, null, { timeout: 8000 }).catch(() => {});
  await settled(page);
  s = await state(page);
  check('The next right answer swaps in a fresh, open jar and its marble falls in', swapCaption === 'Jar 1 is full' && s.count === 1 && s.lid === 'open' && (await caption(page)) === '1 of 40 in jar 2', `"${swapCaption}" -> "${await caption(page)}", lid ${s.lid}`);
  check('No console errors on the desktop run', problems.length === 0, problems.join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ phone
{
  log('\nPhone, 375 x 812');
  const { context, page, problems } = await open({ viewport: { width: 375, height: 812 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await page.goto(URL);
  const nav = page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Practice' });
  if (await nav.isVisible().catch(() => false)) await nav.click();
  else {
    await page.getByRole('button', { name: /menu/i }).first().click();
    await page.getByRole('button', { name: 'Practice' }).first().click();
  }
  const stage = page.locator('.jar-stage');
  await stage.scrollIntoViewIfNeeded();
  const live = await page.locator('.jar-stage[data-live="true"]').waitFor({ timeout: 20000 }).then(() => true, () => false);
  const box = await stage.boundingBox();
  const keyBox = await page.locator('.jar-key').boundingBox();
  check('The jar sits under the question with its key beside it', live && (await page.locator('.jar-inline .jar.compact').count()) === 1 && keyBox.x > box.x + box.width - 1, `stage ${Math.round(box.width)} x ${Math.round(box.height)}`);
  await page.waitForFunction(() => window.__jar?.().resting, null, { timeout: 10000 }).catch(() => {});
  await page.touchscreen.tap(box.x + box.width * 0.45, box.y + box.height * 0.5);
  check('A tap closes the lid', (await lidIs(page, 'closing', 1500)) && (await lidIs(page, 'sealed', 4000)));
  check('No console errors on the phone', problems.length === 0, problems.join(' | '));
  await context.close();
}

// ------------------------------------------------------------------ fallbacks
async function statsOnly(label, options = {}, launch = browser) {
  const { context, page } = await open(options, launch);
  await practice(page);
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
  await page.waitForTimeout(2500);
  const jar = await page.locator('.jar-stage').count();
  const code = await loaded(page, /JarScene|rapier/);
  const stats = await page.locator('aside[aria-label="This visit"]').count();
  check(label, jar === 0 && !code && stats === 1, `jar ${jar}, jar code ${code ? 'downloaded' : 'not downloaded'}`);
  await context.close();
}
log('\nFallbacks');
await statsOnly('Reduced motion: the visit stats, no jar, no jar code', { reducedMotion: 'reduce' });
{
  const soft = await chromium.launch({ channel: 'msedge', headless: true, args: ['--use-angle=swiftshader', '--use-gl=angle', '--disable-gpu', '--enable-unsafe-swiftshader'] });
  await statsOnly('Software WebGL (SwiftShader): the visit stats, no jar, no jar code', {}, soft);
  await soft.close();
}

await browser.close();
log(`\n${failures === 0 ? 'All checks passed.' : `${failures} check(s) failed.`}`);
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
process.exitCode = failures ? 1 : 0;
