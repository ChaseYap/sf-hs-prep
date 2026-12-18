// The hero's still images (Edge via playwright-core): the settled desk, captured from the live scene
// at deviceScaleFactor 2, wide at 1440x900 and phone at 390x844, in the light and dark themes.
// They replace src/assets/hero/desk-{wide,phone}-{light,dark}.jpg. Rebuild after.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/stills.mjs              (in another)
//   node scripts/stills.mjs --peek       (also saves whole-page views in screenshots/hero/)
//
// Waits for the stage to report data-frameloop="demand" (everything asleep), hides the replay
// button, and screenshots the stage only. The wide still is scaled to 1600 px across (a budget
// Chromebook shows the stage about 1050 px wide), the phone one kept at 2x. Each is encoded as
// JPEG in the browser itself, so no image tools are needed. Uses a fresh test browser with no
// saved progress or key.
import { chromium } from 'playwright-core';
import fs from 'node:fs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const OUT = 'src/assets/hero';
const PEEK = process.argv.includes('--peek');
const SHOTS = [
  { name: 'wide', viewport: { width: 1440, height: 900 }, width: 1600 },
  { name: 'phone', viewport: { width: 390, height: 844 }, mobile: true, width: null },
];
fs.mkdirSync(OUT, { recursive: true });
if (PEEK) fs.mkdirSync('screenshots/hero', { recursive: true });

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [];

/** PNG bytes to JPEG bytes, scaled to `width` px across (or kept), using a blank page's canvas. */
async function toJpeg(png, width, quality = 0.84) {
  const page = await browser.newPage();
  const b64 = await page.evaluate(
    async ([src, w, q]) => {
      const img = new Image();
      img.src = `data:image/png;base64,${src}`;
      await img.decode();
      const scale = w ? w / img.naturalWidth : 1;
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale);
      c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext('2d');
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c.toDataURL('image/jpeg', q).split(',')[1];
    },
    [png.toString('base64'), width, quality],
  );
  await page.close();
  return Buffer.from(b64, 'base64');
}

for (const theme of ['light', 'dark']) {
  for (const shot of SHOTS) {
    const context = await browser.newContext({
      viewport: shot.viewport,
      deviceScaleFactor: 2,
      isMobile: !!shot.mobile,
      hasTouch: !!shot.mobile,
    });
    await context.addInitScript((t) => localStorage.setItem('sfprep_theme', t), theme);
    const page = await context.newPage();
    page.on('console', (m) => m.type() === 'error' && problems.push(`${theme} ${shot.name}: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`${theme} ${shot.name}: ${e.message}`));
    await page.goto(URL);
    await page.evaluate(() => document.fonts.ready);
    const stage = page.locator('.hero-stage');
    await stage.waitFor();
    try {
      await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 15000 });
    } catch {
      // Arrived too late (over 4 s): the still stayed. Start it by hand, as she would.
      await page.getByRole('button', { name: 'Drop them again' }).click();
      await page.waitForSelector('.hero-stage[data-live="true"]', { timeout: 15000 });
    }
    await page.waitForSelector('.hero-stage[data-frameloop="demand"]', { timeout: 30000 });
    await page.addStyleTag({ content: '.hero-drop, .hero-chip { visibility: hidden !important; }' });
    await page.waitForTimeout(400);
    const png = await stage.screenshot({ type: 'png' });
    const jpg = await toJpeg(png, shot.width);
    const file = `${OUT}/desk-${shot.name}-${theme}.jpg`;
    fs.writeFileSync(file, jpg);
    console.log(`${file}  ${Math.round(jpg.length / 1024)} KB`);
    if (PEEK) await page.screenshot({ path: `screenshots/hero/home-${shot.name}-${theme}.png` });
    await context.close();
  }
}

await browser.close();
if (problems.length) {
  console.log(`\nConsole problems:\n${problems.join('\n')}`);
  process.exitCode = 1;
}
