// Home's 3D jar under rough handling: spam clicks (shakes) and fast mouse flicks.
// Runs against a developer build (npm run dev) or a preview with ?dev=1, where
// window.__heroJar reports the moving marbles.
//
//   node scripts/shake3d.mjs                      (default http://localhost:5173/)
//   SHAKE_URL=http://localhost:4173/?dev=1 node scripts/shake3d.mjs
//
// Passes when no marble rises more than a marble's width above the rim, none gets out, and
// everything falls asleep again afterwards. Never enters or sends an API key.
import { chromium } from 'playwright-core';

const URL = process.env.SHAKE_URL || 'http://localhost:5173/';
// The same 396 marbles fps3d.mjs uses: the jar shows 160 of them, the newest 30 moving.
const MARBLES = { 'Verbal Skills': 84, 'Quantitative Skills': 54, Reading: 36, Mathematics: 72, Language: 78, 'Star Reading: Vocab in Context': 24, 'Star Math: Algebra & Functions': 18, 'Star Reading: Inference & Craft': 12, 'Star Math: Geometry & Data': 18 };
const RIM = 2.25; // JAR.height in src/lib/jar3d.js
const INNER = 0.95; // JAR.inner
const CEILING = RIM + 0.3; // one marble's width above the rim

const seed = (marbles) => {
  localStorage.setItem('sfprep_progress_v1', JSON.stringify({ version: 1, goal: 30, days: {}, sessions: [], marbles }));
};

const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
await context.addInitScript(seed, MARBLES);
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(URL);
await page.waitForSelector('main [data-jar="physics"]', { timeout: 20000 });

const bodies = () => page.evaluate(() => window.__heroJar?.() || null);
const settle = async (ms = 9000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const b = await bodies();
    if (b && b.filter((x) => x && x.dynamic).every((x) => x.sleeping)) return Date.now() - t0;
    await page.waitForTimeout(150);
  }
  return null;
};
check('hook available (dev build or ?dev=1)', ((await bodies()) || []).some((x) => x && x.dynamic));
check('pour settles before the test', (await settle(12000)) !== null);

// Track the highest point and fastest speed while something happens.
const watch = async (label, act) => {
  const stats = { maxY: -1, maxSpeed: 0, above: 0 };
  let done = false;
  const sampler = (async () => {
    while (!done) {
      const b = await bodies();
      for (const x of b || []) {
        if (!x || !x.dynamic) continue;
        stats.maxY = Math.max(stats.maxY, x.y);
        stats.maxSpeed = Math.max(stats.maxSpeed, x.speed);
        if (x.y > CEILING) stats.above++;
      }
      await page.waitForTimeout(16);
    }
  })();
  await act();
  await page.waitForTimeout(1200);
  done = true;
  await sampler;
  const settled = await settle();
  const end = await bodies();
  const out = (end || []).filter((x) => x && x.dynamic && (x.y < -0.3 || x.y > RIM + 0.2 || Math.hypot(x.x, x.z) > INNER));
  console.log(`${label}: highest ${stats.maxY.toFixed(2)} (rim ${RIM}), fastest ${stats.maxSpeed.toFixed(1)} u/s, samples above ${CEILING}: ${stats.above}, settled in ${settled ?? 'never'} ms`);
  check(`${label}: no marble flies more than a marble's width over the rim`, stats.maxY <= CEILING, `highest ${stats.maxY.toFixed(2)}`);
  check(`${label}: everything settles again`, settled !== null);
  check(`${label}: no marble ends up outside the glass`, out.length === 0, `${out.length} outside`);
  return stats;
};

const shakeBtn = page.getByRole('button', { name: /^Shake the marble jar/ });
const box = await shakeBtn.boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height * 0.65;

// 1. One shake: marbles should visibly hop.
const one = await watch('one shake', async () => {
  await page.mouse.click(cx, cy);
});
check('one shake: the marbles hop (something rises)', one.maxSpeed > 1.5, `fastest ${one.maxSpeed.toFixed(1)}`);

// 2. Spam: 30 clicks, 70 ms apart (about 14 a second), moving the mouse a little each time.
await watch('30 spam clicks', async () => {
  for (let i = 0; i < 30; i++) {
    await page.mouse.click(cx + Math.sin(i) * 30, cy + Math.cos(i * 1.3) * 20);
    await page.waitForTimeout(70);
  }
});

// 3. Fast flicks through the pile: the mouse still moves the marbles, without flinging them.
const flick = await watch('fast mouse flicks', async () => {
  // Side to side across the pile at a few heights, each sweep in about 0.15 s, then up and down.
  for (const f of [0.2, 0.26, 0.32, 0.38, 0.29]) {
    const y = box.y + box.height * f;
    await page.mouse.move(box.x + box.width * 0.15, y, { steps: 1 });
    for (let s = 1; s <= 9; s++) {
      await page.mouse.move(box.x + box.width * (0.15 + 0.7 * (s / 9)), y, { steps: 1 });
      await page.waitForTimeout(16);
    }
  }
  for (let s = 0; s <= 12; s++) {
    await page.mouse.move(cx, box.y + box.height * (0.15 + 0.3 * Math.abs(Math.sin(s / 2))), { steps: 1 });
    await page.waitForTimeout(16);
  }
});
check('fast mouse flicks: the mouse still moves marbles', flick.maxSpeed > 1, `fastest ${flick.maxSpeed.toFixed(1)}`);

// 4. Spam clicks while sweeping the mouse.
await watch('spam clicks while sweeping', async () => {
  for (let i = 0; i < 24; i++) {
    const x = box.x + box.width * (0.2 + 0.6 * ((i % 6) / 5));
    await page.mouse.move(x, cy + (i % 2 ? 30 : -30), { steps: 2 });
    await page.mouse.down();
    await page.mouse.up();
    await page.waitForTimeout(50);
  }
});

check('no page errors', errors.length === 0, errors.join(' | '));
await browser.close();

let failed = 0;
for (const c of checks) {
  if (!c.ok) failed++;
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  (${c.detail})` : ''}`);
}
console.log(`${checks.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
