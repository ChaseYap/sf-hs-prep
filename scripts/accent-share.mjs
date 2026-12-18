// How much of each screen is the accent color (the palette's 60/30/10 rule: the accent at 10% or
// less), light and dark, at 1440x900 (what fits on the first screen). Edge via playwright-core.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/accent-share.mjs        (in another)
//
// A pixel counts as accent when it is within a small OKLab distance of the theme's --accent (the
// cobalt, its hover and its anti-aliased edges included). Runs with made-up progress in a test
// browser; never touches a real profile.
import { chromium } from 'playwright-core';
import { richProgress } from './seedProgress.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const LIMIT = 0.1;
const SCREENS = ['Home', 'Practice', 'Sprint', 'Custom test', 'Full test', 'Progress', 'Import'];

const browser = await chromium.launch({ channel: 'msedge', headless: true });
let over = 0;
for (const theme of ['light', 'dark']) {
  console.log(`\n== ${theme} ==`);
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  await context.addInitScript(
    ([t, p]) => {
      localStorage.setItem('sfprep_theme', t);
      localStorage.setItem('sfprep_progress_v1', p);
    },
    [theme, JSON.stringify(richProgress())],
  );
  const page = await context.newPage();
  await page.goto(URL);
  for (const name of SCREENS) {
    await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true }).click();
    await page.waitForTimeout(name === 'Home' ? 6500 : 1500); // Home: let the desk drop and settle
    await page.mouse.move(2, 2);
    const png = (await page.screenshot()).toString('base64');
    const share = await page.evaluate(async (data) => {
      const img = new Image();
      img.src = `data:image/png;base64,${data}`;
      await img.decode();
      const c = new OffscreenCanvas(img.width, img.height);
      const ctx = c.getContext('2d');
      ctx.drawImage(img, 0, 0);
      const px = ctx.getImageData(0, 0, img.width, img.height).data;
      // The theme's accent, resolved by the browser.
      const probe = document.createElement('div');
      probe.style.color = 'var(--accent)';
      document.body.append(probe);
      const pc = new OffscreenCanvas(1, 1).getContext('2d');
      pc.fillStyle = getComputedStyle(probe).color;
      pc.fillRect(0, 0, 1, 1);
      const [ar, ag, ab] = pc.getImageData(0, 0, 1, 1).data;
      probe.remove();
      const lin = (v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
      const oklab = (r, g, b) => {
        [r, g, b] = [lin(r), lin(g), lin(b)];
        const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
        const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
        const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
        return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
      };
      const A = oklab(ar, ag, ab);
      let hit = 0;
      for (let i = 0; i < px.length; i += 4) {
        const [L, a, b] = oklab(px[i], px[i + 1], px[i + 2]);
        if (Math.hypot(L - A[0], a - A[1], b - A[2]) < 0.09) hit++;
      }
      return { share: hit / (px.length / 4), accent: `#${[ar, ag, ab].map((v) => v.toString(16).padStart(2, '0')).join('').toUpperCase()}` };
    }, png);
    const ok = share.share <= LIMIT;
    if (!ok) over++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${name.padEnd(12)} ${(share.share * 100).toFixed(2).padStart(6)}% accent (${share.accent})`);
  }
  await context.close();
}
await browser.close();
console.log(over ? `\n${over} screen(s) over ${LIMIT * 100}%.` : `\nEvery screen keeps the accent at ${LIMIT * 100}% or less.`);
process.exitCode = over ? 1 : 0;
