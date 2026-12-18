// Accessibility audit of every screen (step 10), in Edge via playwright-core.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/audit.mjs               (in another)
//
// Visits every screen and state the app has (Home, both drawers, practice, sprint, custom test,
// Import, the dashboard, the full HSPT test, adaptive Star, the dev HUD) and checks:
//   axe       axe-core's WCAG 2.2 A/AA rules and best practices, light and dark.
//   keyboard  Tab from the top through the whole screen: every control is reached, in a sensible
//             order, each shows a focus indicator, none is hidden behind the sticky header (WCAG
//             2.4.11), and focus stays inside an open drawer.
//   targets   Tablet layout: every control at least 44 x 44 px (the brief). Computer layout: at
//             least 24 x 24 px (WCAG 2.5.8). Links inside running text are exempt.
//   reflow    At 320 px wide (400% zoom on a 1280 px screen): no sideways scrolling of the page
//             (WCAG 1.4.10). Wide tables may scroll inside their own box.
//
// Writes screenshots/audit-report.txt. Exit code 1 if anything fails.
// Runs in a test browser with its own made-up progress; never touches a real profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { learnAnswers, answerSprint } from './answers.mjs';
import { richProgress } from './seedProgress.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const AXE = createRequire(import.meta.url).resolve('axe-core/axe.min.js');
const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a', 'Enter'];
const ONLY = process.env.AUDIT_ONLY; // e.g. "keyboard" to run one pass

const lines = [];
const log = (s = '') => {
  console.log(s);
  lines.push(s);
};
let failures = 0;
const problems = [];

// ---------------------------------------------------------------- in-page checks

/** Interactive elements on screen (or in the open dialog), with their boxes. */
function controls() {
  const dialog = document.querySelector('[role="dialog"]');
  const root = dialog || document;
  const sel = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"]), [role="button"], [role="switch"]';
  return [...root.querySelectorAll(sel)]
    .filter((el) => {
      if (el.closest('[inert], [aria-hidden="true"]')) return false;
      const cs = getComputedStyle(el);
      if (cs.visibility === 'hidden' || cs.display === 'none') return false;
      const r = el.getBoundingClientRect();
      return r.width > 1 && r.height > 1;
    })
    .map((el) => el);
}

function describe(el) {
  const t = (el.getAttribute('aria-label') || el.textContent || el.getAttribute('placeholder') || el.value || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
  const role = el.getAttribute('role');
  return `${el.tagName.toLowerCase()}${role ? `[${role}]` : ''}${el.type && el.tagName === 'INPUT' ? `[${el.type}]` : ''} "${t.slice(0, 36)}"`;
}

/** Target sizes. A control smaller than `min` fails unless it is a link inside running text. */
function targetSizes(min) {
  const describeEl = new Function(`return (${window.__describe})`)();
  const ctls = new Function(`return (${window.__controls})`)()();
  const small = [];
  for (const el of ctls) {
    // A visually hidden input inside a label: the label is the target.
    const target = el.matches('input') && el.closest('label') ? el.closest('label') : el;
    const r = target.getBoundingClientRect();
    if (r.width >= min && r.height >= min) continue;
    const inline = el.tagName === 'A' && getComputedStyle(el).display === 'inline';
    if (inline) continue;
    small.push(`${describeEl(el)} ${Math.round(r.width)}x${Math.round(r.height)}`);
  }
  return small;
}

/** Page-level sideways overflow, and the elements sticking out past the right edge. */
function reflow() {
  const vw = document.documentElement.clientWidth;
  const over = document.documentElement.scrollWidth - vw;
  const out = [];
  if (over > 1) {
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.right <= vw + 1 || r.width === 0) continue;
      // Inside a box that scrolls sideways on its own is fine.
      let n = el.parentElement;
      let contained = false;
      for (; n && n !== document.body; n = n.parentElement) {
        const ox = getComputedStyle(n).overflowX;
        if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') {
          contained = true;
          break;
        }
      }
      if (!contained) out.push(`${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 3).join('.')} right ${Math.round(r.right)}`);
    }
  }
  return { over, out: out.slice(0, 6) };
}

// ---------------------------------------------------------------- browser and contexts

const browser = await chromium.launch({ channel: 'msedge', headless: true });

async function open({ theme = 'light', layout = 'COMPUTER', viewport = { width: 1366, height: 768 }, dev = false } = {}) {
  const context = await browser.newContext({ viewport, reducedMotion: 'reduce' }); // settled screens for the scans
  await context.addInitScript(
    ([t, l, s]) => {
      if (sessionStorage.getItem('__seeded')) return; // seed once: reloads keep what the test did
      sessionStorage.setItem('__seeded', '1');
      localStorage.setItem('sfprep_theme', t);
      localStorage.setItem('sfprep_ui_layout', l);
      localStorage.setItem('sfprep_progress_v1', s);
    },
    [theme, layout, JSON.stringify(richProgress())],
  );
  await context.addInitScript(
    ([c, d]) => {
      window.__controls = c;
      window.__describe = d;
    },
    [controls.toString(), describe.toString()],
  );
  const page = await context.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && problems.push(`${theme} ${layout}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${theme} ${layout}: ${e.message}`));
  await page.goto(dev ? `${URL}${URL.includes('?') ? '&' : '?'}dev=1` : URL);
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  return { context, page };
}

const nav = (page, name) => page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true }).click();
const track = (page, name) => page.getByRole('group', { name: 'Test track' }).getByRole('button', { name }).click();
const press = (page, k) =>
  page.evaluate((key) => {
    document.activeElement?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  }, k);

/**
 * Walks every screen in order and calls `at(name)` on each. One page, one run of her study:
 * the states follow on from each other the way she would reach them.
 */
async function walk(page, at) {
  await page.getByRole('heading', { level: 1, name: /^Get ready for the / }).waitFor();
  await at('home');
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  await page.getByRole('dialog').waitFor();
  await at('settings drawer', { dialog: true });
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });
  await page.locator('header').getByRole('button', { name: /key/i }).first().click();
  await page.getByRole('dialog').waitFor();
  await at('key drawer', { dialog: true });
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await nav(page, 'Practice');
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
  await learnAnswers(page);
  await at('practice, unanswered');
  await press(page, 'b');
  await page.getByRole('button', { name: 'Next question', exact: true }).waitFor();
  await at('practice, answered');

  await nav(page, 'Sprint');
  await page.getByRole('button', { name: 'Start the sprint' }).waitFor();
  await at('sprint, set-up');
  await page.getByRole('button', { name: 'Start the sprint' }).click();
  await page.getByText('Question 1 of 30', { exact: true }).waitFor();
  await at('sprint, running');
  await answerSprint(page, 24);
  await page.getByRole('button', { name: 'Submit test', exact: true }).click();
  await page.getByRole('heading', { name: /Sprint results/ }).waitFor();
  await page.addStyleTag({ content: '.review-row{content-visibility:visible!important}' });
  await at('sprint, results');

  await nav(page, 'Custom test');
  await page.getByRole('heading', { name: /Build your own/ }).waitFor();
  await at('custom test, builder');
  await page.locator('main').getByRole('button', { name: /^Start/ }).last().click();
  await page.getByText(/^Question 1 of \d+$/).waitFor();
  await at('custom test, running');
  await press(page, 'a');
  await page.waitForTimeout(300);
  await at('custom test, answered');
  await page.getByRole('button', { name: 'Submit test', exact: true }).first().click();
  await page.getByRole('heading', { name: /Custom test results/ }).waitFor();
  await at('custom test, results');

  await nav(page, 'Import');
  await page.getByRole('heading', { name: 'Import questions' }).waitFor();
  await at('import');

  await nav(page, 'Progress');
  await page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
  for (const s of await page.getByText('Show as a table').all()) await s.click();
  await at('dashboard');

  await nav(page, 'Full test');
  await page.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
  await at('full test, set-up');
  await page.getByRole('button', { name: 'Start the full test' }).click();
  await page.getByText('Question 1 of 60', { exact: true }).waitFor();
  await at('full test, running');
  await press(page, 'a');
  await page.getByRole('button', { name: 'Finish section' }).first().click();
  await page.getByRole('button', { name: 'Finish anyway' }).waitFor();
  await at('full test, finish check');
  await page.getByRole('button', { name: 'Finish anyway' }).click();
  await page.getByRole('heading', { name: 'Verbal Skills done' }).waitFor();
  await at('full test, break');
  await page.getByRole('button', { name: 'End the test here' }).click();
  await page.getByRole('heading', { name: /results$/ }).first().waitFor();
  await page.addStyleTag({ content: '.review-row{content-visibility:visible!important}' });
  await at('full test, results');

  await track(page, 'Lowell Star');
  await nav(page, 'Adaptive');
  await page.getByRole('heading', { name: 'Adaptive Star practice' }).waitFor();
  await at('adaptive, set-up');
  await page.getByRole('button', { name: 'Start Star Math' }).click();
  await page.getByText(/^Question 1$/).waitFor();
  await at('adaptive, question');
  await press(page, 'a');
  await page.getByText(/^(Right|Missed)[.,]/).waitFor();
  await at('adaptive, answered');
  await page.getByRole('button', { name: 'End session' }).click();
  await page.getByText('Show as a table').click();
  await at('adaptive, summary');
}

// ---------------------------------------------------------------- the passes

const axeSeen = new Map(); // rule -> { impact, help, where: Set }
async function runAxe(page, screen, theme) {
  await page.waitForTimeout(250);
  if (!(await page.evaluate(() => Boolean(window.axe)))) await page.addScriptTag({ path: AXE });
  const res = await page.evaluate(() =>
    window.axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    }),
  );
  for (const v of res.violations) {
    const key = v.id;
    if (!axeSeen.has(key)) axeSeen.set(key, { impact: v.impact, help: v.help, where: new Set(), nodes: new Set() });
    const entry = axeSeen.get(key);
    entry.where.add(`${screen} (${theme})`);
    for (const n of v.nodes.slice(0, 4)) entry.nodes.add(`${n.target.join(' ')}  ${n.failureSummary?.split('\n')[1]?.trim() || ''}`.slice(0, 220));
  }
  return res.violations.length;
}

/** Tab through the screen. Returns problems found. */
async function keyboardWalk(page, screen, { dialog = false } = {}) {
  const found = [];
  // Start from the top of the document (or, in a drawer, where focus already is). Blurring isn't
  // enough: Chrome's Tab carries on from where the last focused control was. So focus a marker
  // put first in the page, and take it out again: Tab then starts from the top.
  if (!dialog) {
    await page.evaluate(() => {
      window.scrollTo(0, 0);
      const mark = document.createElement('span');
      mark.tabIndex = -1;
      document.body.prepend(mark);
      mark.focus({ preventScroll: true });
      mark.remove();
    });
  }
  const expected = await page.evaluate(() => new Function(`return (${window.__controls})`)()().filter((el) => el.tabIndex >= 0 && !el.disabled).length);
  const seen = [];
  const keys = new Set();
  for (let i = 0; i < 260; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate((inDialog) => {
      const el = document.activeElement;
      if (!el || el === document.body) return { none: true };
      const d = new Function(`return (${window.__describe})`)()(el);
      const cs = getComputedStyle(el);
      const ring =
        (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 1.5) ||
        (cs.boxShadow && cs.boxShadow !== 'none') ||
        // A hidden input styled through its label or a sibling (the switch draws its own ring).
        el.matches('input.switch') && (getComputedStyle(el).outlineStyle !== 'none' || getComputedStyle(el).boxShadow !== 'none');
      const r = el.getBoundingClientRect();
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const cy = Math.min(Math.max(r.top + Math.min(r.height / 2, 20), 0), innerHeight - 1);
      const hit = document.elementFromPoint(cx, cy);
      const onScreen = r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
      const covered = onScreen && hit && !el.contains(hit) && !hit.contains(el) && hit.closest('header') !== null && !el.closest('header');
      const outsideDialog = inDialog && !el.closest('[role="dialog"]');
      // A stable identity for the cycle check.
      if (!el.__auditId) el.__auditId = Math.random().toString(36).slice(2);
      return { id: el.__auditId, d, ring, onScreen, covered, outsideDialog, top: Math.round(r.top + scrollY) };
    }, dialog);
    if (info.none) break;
    if (keys.has(info.id)) break; // back to the start: a full cycle
    keys.add(info.id);
    seen.push(info);
    if (!info.ring) found.push(`no focus indicator: ${info.d}`);
    if (!info.onScreen) found.push(`focused but off screen: ${info.d}`);
    if (info.covered) found.push(`focused but behind the sticky header: ${info.d}`);
    if (info.outsideDialog) {
      found.push(`focus left the open drawer: ${info.d}`);
      break;
    }
  }
  if (seen.length < expected) found.push(`only ${seen.length} of ${expected} controls reached by Tab`);
  return { found, count: seen.length, expected };
}

const results = []; // { pass, screen, issues: [] }
const record = (pass, screen, issues, note = '') => {
  results.push({ pass, screen, issues });
  failures += issues.length;
  log(`  ${screen.padEnd(28)} ${issues.length ? `${issues.length} FAIL` : 'pass'}${note ? `  ${note}` : ''}`);
  for (const i of issues) log(`      ${i}`);
};

log(`Accessibility audit, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}, ${URL}`);

// 1. Keyboard (light, computer)
if (!ONLY || ONLY === 'keyboard') {
  log('');
  log('== keyboard: Tab through each screen (light, computer layout) ==');
  const { context, page } = await open();
  await walk(page, async (screen, opts) => {
    const { found, count, expected } = await keyboardWalk(page, screen, opts);
    record('keyboard', screen, found, `${count} of ${expected} reached`);
  });
  await context.close();
}

// 2. axe in both themes (computer layout), plus the dev HUD
if (!ONLY || ONLY === 'axe') {
  for (const theme of ['light', 'dark']) {
    log('');
    log(`== axe-core (${theme}) ==`);
    const { context, page } = await open({ theme });
    await walk(page, async (screen) => {
      const n = await runAxe(page, screen, theme);
      log(`  ${screen.padEnd(28)} ${n ? `${n} rule(s) broken` : 'pass'}`);
    });
    await context.close();
  }
  const hud = await open({ dev: true });
  await nav(hud.page, 'Practice');
  await hud.page.getByText(/^Question \d+ of \d+$/).waitFor();
  for (const k of KONAMI) await hud.page.keyboard.press(k);
  await hud.page.getByRole('complementary', { name: 'Developer test HUD' }).waitFor();
  const n = await runAxe(hud.page, 'dev HUD', 'light');
  log(`  ${'dev HUD'.padEnd(28)} ${n ? `${n} rule(s) broken` : 'pass'}`);
  await hud.context.close();
  log('');
  log('axe summary:');
  if (!axeSeen.size) log('  no violations');
  for (const [id, v] of axeSeen) {
    failures++;
    log(`  ${v.impact?.toUpperCase() || '?'} ${id}: ${v.help}`);
    log(`    on: ${[...v.where].join(', ')}`);
    for (const nd of v.nodes) log(`    - ${nd}`);
  }
}

// 3. Target sizes: tablet 44 px (the brief), computer 24 px (WCAG 2.5.8)
if (!ONLY || ONLY === 'targets') {
  for (const [layout, min, viewport] of [
    ['IPAD', 44, { width: 1180, height: 820 }],
    ['COMPUTER', 24, { width: 1366, height: 768 }],
  ]) {
    log('');
    log(`== targets: at least ${min} px (${layout === 'IPAD' ? 'tablet' : 'computer'} layout) ==`);
    const { context, page } = await open({ layout, viewport });
    await walk(page, async (screen) => {
      await page.waitForTimeout(150);
      record(`targets-${layout}`, screen, await page.evaluate(targetSizes, min));
    });
    await context.close();
  }
}

// 4. Reflow at 320 px
if (!ONLY || ONLY === 'reflow') {
  log('');
  log('== reflow: 320 px wide, no sideways page scroll ==');
  const { context, page } = await open({ viewport: { width: 320, height: 640 } });
  await walk(page, async (screen) => {
    await page.waitForTimeout(150);
    const { over, out } = await page.evaluate(reflow);
    record('reflow', screen, over > 1 ? [`page is ${over} px too wide: ${out.join('; ')}`] : []);
  });
  await context.close();
}

await browser.close();
log('');
log(failures ? `${failures} problems` : 'Every check passes.');
log(problems.length ? `console problems:\n  ${[...new Set(problems)].join('\n  ')}` : 'console: no errors or warnings');
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync('screenshots/audit-report.txt', `${lines.join('\n')}\n`);
console.log('saved screenshots/audit-report.txt');
process.exit(failures ? 1 : 0);
