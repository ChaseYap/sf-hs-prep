// Contrast check (WCAG 2.x formula), light and dark, in Edge via playwright-core.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/contrast.mjs            (in another)
//
// 1. Tokens: every text pair the design uses (4.5:1) and every graphic pair (3:1: field edges,
//    focus ring, the accent's bars and dots, status marks), read from the live CSS variables.
// 2. Screens: every visible piece of text on Home, Settings, the key drawer, practice (unanswered,
//    right, wrong), the custom test builder, Import, a running sprint, results (all 30 rows), and
//    the tablet layout with a passage. Each is compared with the color actually behind it (its
//    backgrounds stacked up, transparency included). Large text (24 px, or 18.66 px bold) needs
//    3:1, other text 4.5:1. Text-field, select and switch edges need 3:1 against what's behind.
//    Disabled controls are exempt (WCAG 1.4.3), and are listed apart.
//
// Writes screenshots/contrast-report.txt. Exit code 1 if anything fails.
// Runs in a test browser with its own made-up progress; never touches a real profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { answerSprint, learnAnswers } from './answers.mjs';
import { richProgress } from './seedProgress.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const today = new Date().toISOString().slice(0, 10);
const SEED = JSON.stringify({
  version: 1,
  goal: 30,
  days: { [today]: { answered: 18, correct: 14 } },
  sessions: [{ id: 'practice-HSPT-0', kind: 'practice', exam: 'HSPT', day: today, at: 1, answered: 18, correct: 14, total: 0 }],
  marbles: { 'Verbal Skills': 40, 'Quantitative Skills': 30, Reading: 20, Mathematics: 35, Language: 25 },
});

const lines = [];
const log = (s = '') => {
  console.log(s);
  lines.push(s);
};
let failures = 0;

/** In the page: color parsing and contrast, shared by both checks. */
function installHelpers() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  // Any CSS color (hex, rgb, color-mix, oklab...) to [r, g, b, a] in sRGB, via the canvas.
  const rgba = (css) => {
    if (!css || css === 'transparent') return [0, 0, 0, 0];
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = '#000';
    ctx.fillStyle = css;
    ctx.fillRect(0, 0, 1, 1);
    // getImageData already gives straight (not premultiplied) color: only alpha needs scaling.
    const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
    return a ? [r, g, b, a / 255] : [0, 0, 0, 0];
  };
  const over = (top, under) => {
    const a = top[3];
    return [0, 1, 2].map((i) => top[i] * a + under[i] * (1 - a)).concat(1);
  };
  const lum = ([r, g, b]) => {
    const f = (v) => {
      v /= 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  };
  const ratio = (a, b) => {
    const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
    return (x + 0.05) / (y + 0.05);
  };
  const hex = (c) => `#${c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')}`;
  /** The opaque color behind an element: its own and its ancestors' backgrounds, stacked. A
   *  positioned layer marked data-backdrop (the sliding pill of a segmented switch) is painted
   *  under its parent's content, so it counts as part of that parent's background. */
  const behind = (el, includeSelf = true) => {
    const layers = [];
    let image = false;
    for (let n = includeSelf ? el : el.parentElement; n; n = n.parentElement) {
      const backdrop = n.querySelector(':scope > [data-backdrop]');
      const bc = backdrop ? rgba(getComputedStyle(backdrop).backgroundColor) : [0, 0, 0, 0];
      if (bc[3] > 0) layers.push(bc);
      if (bc[3] >= 1) break;
      const cs = getComputedStyle(n);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') image = true;
      const c = rgba(cs.backgroundColor);
      if (c[3] > 0) layers.push(c);
      if (c[3] >= 1) break;
    }
    let out = [255, 255, 255, 1];
    for (const l of layers.reverse()) out = over(l, out);
    return { color: out, image };
  };
  window.__contrast = { rgba, over, ratio, hex, behind };
}

/** In the page: every visible text and field edge on screen (or in `root`), with its contrast. */
function scanPage(rootSel) {
  const { rgba, over, ratio, hex, behind } = window.__contrast;
  const root = (rootSel && document.querySelector(rootSel)) || document.body;
  const results = [];
  const opacityOf = (el) => {
    let o = 1;
    for (let n = el; n; n = n.parentElement) o *= Number(getComputedStyle(n).opacity);
    return o;
  };
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false; // sr-only text is 1 px
    const cs = getComputedStyle(el);
    if (cs.visibility === 'hidden' || cs.display === 'none') return false;
    return opacityOf(el) > 0.05;
  };
  const describe = (el) => {
    const t = (el.getAttribute('aria-label') || el.textContent || el.placeholder || el.value || '').replace(/\s+/g, ' ').trim();
    return `${el.tagName.toLowerCase()} "${t.slice(0, 40)}"`;
  };
  const disabled = (el) => el.closest('button:disabled, input:disabled, select:disabled, textarea:disabled, [aria-disabled="true"]') !== null;

  // Text: elements with their own text, plus text fields' values and placeholders.
  const seen = new Set();
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.textContent.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || el.closest('option, script, style, svg, noscript')) continue;
    seen.add(el);
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const size = parseFloat(cs.fontSize);
    const large = size >= 24 || (size >= 18.66 && Number(cs.fontWeight) >= 700);
    const bg = behind(el);
    let fg = rgba(cs.color);
    const op = opacityOf(el);
    fg = [...fg.slice(0, 3), fg[3] * op];
    const shown = over(fg, bg.color);
    results.push({ kind: 'text', what: describe(el), ratio: ratio(shown, bg.color), need: large ? 3 : 4.5, fg: hex(shown), bg: hex(bg.color), image: bg.image, disabled: disabled(el), size: Math.round(size) });
  }
  for (const el of root.querySelectorAll('input:not([type=checkbox]):not([type=radio]), textarea, select')) {
    if (!visible(el)) continue;
    const cs = getComputedStyle(el);
    const bg = behind(el);
    const isEmpty = 'value' in el && !el.value && el.placeholder;
    const fg = over(rgba(isEmpty ? getComputedStyle(el, '::placeholder').color : cs.color), bg.color);
    results.push({ kind: isEmpty ? 'placeholder' : 'field text', what: describe(el), ratio: ratio(fg, bg.color), need: 4.5, fg: hex(fg), bg: hex(bg.color), image: bg.image, disabled: el.disabled });
    // The field's edge against what's around it (WCAG 1.4.11).
    const around = behind(el, false);
    const edge = over(rgba(cs.borderTopColor), around.color);
    if (parseFloat(cs.borderTopWidth) > 0) results.push({ kind: 'field edge', what: describe(el), ratio: ratio(edge, around.color), need: 3, fg: hex(edge), bg: hex(around.color), image: around.image, disabled: el.disabled });
  }
  for (const el of root.querySelectorAll('input.switch')) {
    if (!visible(el)) continue;
    const around = behind(el, false);
    const cs = getComputedStyle(el);
    const edge = over(rgba(el.checked ? cs.backgroundColor : cs.borderTopColor), around.color);
    results.push({ kind: 'switch edge', what: describe(el.closest('label') || el), ratio: ratio(edge, around.color), need: 3, fg: hex(edge), bg: hex(around.color), image: around.image, disabled: el.disabled });
  }
  return results;
}

/** In the page: the design's token pairs. */
function tokenPairs(dark) {
  const { rgba, over, ratio } = window.__contrast;
  const css = getComputedStyle(document.documentElement);
  const v = (name) => rgba(css.getPropertyValue(`--${name}`).trim());
  const backs = ['bg', 'surface', 'surface-2', 'tint-success', 'tint-error', 'tint-accent'];
  const solid = (name) => over(v(name), v('surface'));
  const rows = [];
  const text = ['text', 'text-muted', 'accent', 'success', 'error', ...(dark ? ['warning'] : [])];
  for (const fg of text) for (const bg of backs) rows.push({ kind: 'text', pair: `${fg} on ${bg}`, ratio: ratio(solid(fg), solid(bg)), need: 4.5 });
  rows.push({ kind: 'text', pair: 'accent-contrast on accent', ratio: ratio(solid('accent-contrast'), solid('accent')), need: 4.5 });
  // Graphics that carry meaning: field edges, the focus ring, the accent (bars, dots), status marks.
  const graphics = ['field', 'focus', 'accent', 'success', 'error', 'warning'];
  for (const fg of graphics) for (const bg of ['bg', 'surface', 'surface-2']) rows.push({ kind: 'graphic', pair: `${fg} on ${bg}`, ratio: ratio(solid(fg), solid(bg)), need: 3 });
  return rows;
}

const fmt = (r) => r.toFixed(2);

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [];
log(`Contrast check, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}, ${URL}`);

async function open(theme, layout = 'COMPUTER', viewport = { width: 1366, height: 768 }, seed = SEED) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' }); // settled screens, no motion mid-scan
  await context.addInitScript(
    ([t, l, s]) => {
      localStorage.setItem('sfprep_theme', t);
      localStorage.setItem('sfprep_ui_layout', l);
      localStorage.setItem('sfprep_progress_v1', s);
    },
    [theme, layout, seed],
  );
  await context.addInitScript(installHelpers);
  const page = await context.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(`${theme}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${theme}: ${e.message}`));
  await page.goto(URL);
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  return { context, page };
}
const nav = (page, name) => page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true }).click();
const settle = (page) => page.waitForTimeout(400);

const summary = [];
async function scan(page, theme, screen, root) {
  await settle(page);
  const rows = await page.evaluate(scanPage, root || null);
  const checked = rows.filter((r) => !r.disabled && !r.image);
  const fails = checked.filter((r) => r.ratio < r.need);
  const min = checked.reduce((m, r) => (r.ratio / r.need < m.ratio / m.need ? r : m), checked[0] || { ratio: 99, need: 1 });
  const imageRows = rows.filter((r) => r.image && !r.disabled);
  const dis = rows.filter((r) => r.disabled);
  summary.push({ theme, screen, n: checked.length, fails: fails.length, min });
  log(`  ${screen.padEnd(34)} ${String(checked.length).padStart(4)} checked  ${fails.length ? `${fails.length} FAIL` : 'pass'}  lowest ${fmt(min.ratio)}:1 (needs ${min.need}) ${min.what || ''}`);
  for (const f of fails) log(`      FAIL ${f.kind} ${f.what}: ${fmt(f.ratio)}:1, needs ${f.need} (${f.fg} on ${f.bg}, ${f.size ?? '-'} px)`);
  for (const f of imageRows) log(`      note: over an image or gradient, not judged: ${f.kind} ${f.what}`);
  if (dis.length) log(`      exempt (disabled): ${dis.map((d) => `${d.what} ${fmt(d.ratio)}:1`).join('; ')}`);
  failures += fails.length;
}

for (const theme of ['light', 'dark']) {
  log('');
  log(`== ${theme} ==`);
  const { context, page } = await open(theme);

  // Tokens
  const pairs = await page.evaluate(tokenPairs, theme === 'dark');
  const bad = pairs.filter((p) => p.ratio < p.need);
  for (const kind of ['text', 'graphic']) {
    const k = pairs.filter((p) => p.kind === kind);
    const low = k.reduce((m, p) => (p.ratio < m.ratio ? p : m));
    log(`  tokens, ${kind} (${kind === 'text' ? '4.5' : '3'}:1): ${k.length} pairs, ${k.filter((p) => p.ratio < p.need).length} fail, lowest ${low.pair} ${fmt(low.ratio)}:1`);
  }
  for (const p of bad) log(`      FAIL token ${p.pair}: ${fmt(p.ratio)}:1, needs ${p.need}`);
  failures += bad.length;

  // Screens
  await page.getByRole('heading', { level: 1, name: /^Get ready for the / }).waitFor();
  await scan(page, theme, 'home');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await scan(page, theme, 'settings drawer', '[role="dialog"]');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.locator('header').getByRole('button', { name: /key/i }).first().click();
  await page.getByRole('dialog').waitFor();
  await scan(page, theme, 'key drawer', '[role="dialog"]');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
  await learnAnswers(page);
  await scan(page, theme, 'practice, unanswered');
  const pick = (right) =>
    page.evaluate((want) => {
      const opts = [...document.querySelectorAll('main [data-option]')];
      const key = `${document.querySelector('main h2.t-question')?.textContent}|${opts.map((b) => b.querySelector('.flex-1')?.textContent).join('|')}`;
      const c = Math.max(0, window.__answers?.[key] ?? 0);
      return 'abcd'[want ? c : (c + 1) % 4];
    }, right);
  const pressKey = (k) => page.evaluate((key) => {
    document.activeElement?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, k);
  await pressKey(await pick(true));
  await scan(page, theme, 'practice, answered right');
  await pressKey('Enter');
  await settle(page);
  await pressKey(await pick(false));
  await scan(page, theme, 'practice, answered wrong');

  await nav(page, 'Custom test');
  await page.getByRole('heading', { name: /Build your own/ }).waitFor();
  await scan(page, theme, 'custom test builder');
  await nav(page, 'Import');
  await settle(page);
  await scan(page, theme, 'import');

  await nav(page, 'Sprint');
  await page.getByRole('button', { name: 'Start the sprint' }).click();
  await page.getByText('Question 1 of 30', { exact: true }).waitFor();
  await scan(page, theme, 'sprint, running');
  await answerSprint(page, 26);
  await page.getByRole('button', { name: 'Submit test', exact: true }).click();
  await page.getByRole('heading', { name: /Sprint results/ }).waitFor();
  // Review rows off screen are skipped by content-visibility; draw them all for the scan.
  await page.addStyleTag({ content: '.review-row{content-visibility:visible!important}' });
  await scan(page, theme, 'results (whole page)');
  await context.close();

  // Tablet layout, a reading question with its passage beside it.
  const tab = await open(theme, 'IPAD', { width: 1180, height: 820 });
  await tab.page.getByRole('button', { name: 'Practice', exact: true }).click();
  await tab.page.getByText(/^Question \d+ of \d+$/).waitFor();
  await tab.page.getByLabel('Topic').selectOption('Reading');
  await tab.page.getByRole('region', { name: 'Passage' }).waitFor();
  await scan(tab.page, theme, 'tablet, passage question');
  await tab.context.close();

  // Progress dashboard (step 8), seven weeks of made-up study, every table view open.
  // Chart text is SVG, which the text scan skips: it uses ink-muted and ink, checked as tokens.
  const dash = await open(theme, 'COMPUTER', { width: 1366, height: 768 }, JSON.stringify(richProgress()));
  await nav(dash.page, 'Progress');
  await dash.page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
  for (const s of await dash.page.getByText('Show as a table').all()) await s.click();
  await scan(dash.page, theme, 'dashboard, accuracy, tables open');
  await dash.page.getByRole('group', { name: 'Show by section' }).getByRole('button', { name: 'Pace' }).click();
  await scan(dash.page, theme, 'dashboard, pace');
  await dash.context.close();
  const empty = await open(theme);
  await nav(empty.page, 'Progress');
  await empty.page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
  await scan(empty.page, theme, 'dashboard, little data');
  await empty.context.close();

  // Full HSPT test (step 9): set-up, a section with the confirm notice, a break, and results.
  const sim = await open(theme);
  const sp = sim.page;
  await nav(sp, 'Full test');
  await sp.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
  await scan(sp, theme, 'full test, set-up');
  await sp.getByLabel('Take').selectOption({ value: 'Reading' });
  await sp.getByRole('button', { name: 'Start Reading' }).click();
  await sp.getByText(/^Question 1 of \d+$/).waitFor();
  for (const k of ['a', 'Enter', 'b']) await sp.keyboard.press(k);
  await sp.getByRole('button', { name: 'Finish section' }).first().click();
  await sp.getByRole('button', { name: 'Finish anyway' }).waitFor();
  await scan(sp, theme, 'full test, a section, finish notice');
  await sp.getByRole('button', { name: 'Finish anyway' }).click();
  await sp.getByRole('heading', { name: 'Reading results' }).waitFor();
  await sp.addStyleTag({ content: '.review-row{content-visibility:visible!important}' });
  await scan(sp, theme, 'full test, results (whole page)');
  await sp.getByRole('button', { name: 'Set up another test' }).click();
  await sp.getByRole('button', { name: 'Start the full test' }).click();
  await sp.getByText('Question 1 of 60', { exact: true }).waitFor();
  await sp.getByRole('button', { name: 'Finish section' }).first().click();
  await sp.getByRole('button', { name: 'Finish anyway' }).click();
  await sp.getByRole('heading', { name: 'Verbal Skills done' }).waitFor();
  await scan(sp, theme, 'full test, break');
  // Adaptive Star: set-up, a question with feedback and the level move, the summary with its table.
  await sp.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click();
  await nav(sp, 'Adaptive');
  await sp.getByRole('heading', { name: 'Adaptive Star practice' }).waitFor();
  await scan(sp, theme, 'adaptive, set-up');
  await sp.getByRole('button', { name: 'Start Star Reading' }).click();
  await sp.getByText(/^Question 1$/).waitFor();
  await sp.keyboard.press('a');
  await sp.getByText(/^(Right|Missed)[.,]/).waitFor();
  await scan(sp, theme, 'adaptive, answered');
  await sp.getByRole('button', { name: 'End session' }).click();
  await sp.getByText('Show as a table').click();
  await scan(sp, theme, 'adaptive, summary, table open');
  await sim.context.close();
}
await browser.close();

log('');
log(failures ? `${failures} contrast failures` : 'Every checked pair passes.');
log(problems.length ? `console problems:\n  ${problems.join('\n  ')}` : 'console: no errors or warnings');
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync('screenshots/contrast-report.txt', `${lines.join('\n')}\n`);
console.log('saved screenshots/contrast-report.txt');
process.exit(failures || problems.length ? 1 : 0);
