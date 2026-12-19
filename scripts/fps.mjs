// Frame-rate check for every animation, at normal speed and under 6x CPU throttling (Edge via
// playwright-core). Headless Edge draws frames as fast as it can (about 240 a second here), so
// each animation is traced and Chrome's own per-frame record (PipelineReporter: presented,
// partly presented or dropped) is replayed against a 60 Hz screen: a 1/60 s slot that had
// something to draw but got no new frame is a dropped frame.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/fps.mjs [name-filter]   (in another; FPS_RATES=1,6 by default)
//
// Columns:
//   fps       frames per second a 60 Hz screen would show while it animates (60 = none dropped),
//             from the first new frame after the action to the end of the window
//   drop      1/60 s slots in that time with no new frame
//   late      slots where the compositor moved on but main-thread work (React, physics, Lenis)
//             missed that frame and showed in the next one
//   response  time from the action (or Home's first render) to its first new frame
//   long      long animation frames (50 ms or more) on the main thread, and the longest
//
// Runs in a test browser with its own made-up progress; never touches a real profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { answerSprint, learnAnswers } from './answers.mjs';
import { richProgress } from './seedProgress.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const RATES = (process.env.FPS_RATES || '1,6').split(',').map(Number);
const FILTER = process.argv[2] || '';
const OUT = process.env.FPS_OUT || 'screenshots/fps-report.txt';
const SLOT = 1e6 / 60; // µs
// Deprecation notices printed by three.js and Rapier themselves (library code, not ours).
const LIB_NOTICES = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;
// Windows with no action of hers in them: no response time, every slot counts as motion.
const NO_ACTION = new Set(['home desk takes over (3D)', 'sprint timer ring (2 ticks)', 'full test: section clock (2 ticks)']);
// Changes that don't animate (drawers open and close at once): only the response time counts.
const INSTANT = ['settings drawer opens (instant)', 'settings drawer closes (instant)'];

// A long-time user: 400 right answers (saved under "marbles", the record's name for them).
const MARBLES = {
  'Verbal Skills': 84, 'Star Reading: Vocab in Context': 24, 'Quantitative Skills': 54, 'Star Math: Algebra & Functions': 18,
  Reading: 36, 'Star Reading: Inference & Craft': 12, Mathematics: 72, 'Star Math: Geometry & Data': 18, Language: 78,
};
const today = new Date().toISOString().slice(0, 10);
const SEED = {
  version: 1,
  goal: 30,
  days: { [today]: { answered: 18, correct: 14 } },
  sessions: [{ id: 'practice-HSPT-0', kind: 'practice', exam: 'HSPT', day: today, at: 1, answered: 18, correct: 14, total: 0 }],
  marbles: MARBLES,
};

/** In the page from the start: long animation frames and their scripts, plus marks for each window. */
function pageSetup([seed]) {
  localStorage.setItem('sfprep_theme', 'light');
  localStorage.setItem('sfprep_ui_layout', 'COMPUTER');
  if (seed) localStorage.setItem('sfprep_progress_v1', seed);
  const loaf = (window.__loaf = []);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) {
        const top = [...(e.scripts || [])].sort((a, b) => b.duration - a.duration)[0];
        loaf.push({
          start: e.startTime,
          dur: Math.round(e.duration),
          script: top ? `${top.invoker || top.invokerType || ''} ${(top.sourceURL || '').split('/').pop()}:${top.sourceFunctionName || ''} ${Math.round(top.duration)}ms` : 'render/layout',
        });
      }
    }).observe({ type: 'long-animation-frame', buffered: true });
  } catch {
    /* not supported */
  }
  // Home's window starts when its DOM goes in (the response is its first paint) and covers the
  // whole load sequence; the desk's take-over window follows until the 3D scene is showing.
  const mo = new MutationObserver(() => {
    if (document.querySelector('.intro-line')) {
      mo.disconnect();
      performance.mark('fps:home load sequence:start');
      requestAnimationFrame(() => requestAnimationFrame(() => performance.mark('fps-shown:home load sequence')));
      // The sequence is about 700 ms from the first paint; the 3D desk loads in idle time after.
      setTimeout(() => {
        performance.mark('fps:home load sequence:end');
        performance.mark('fps:home desk takes over (3D):start');
      }, 900);
    }
  });
  mo.observe(document, { childList: true, subtree: true });
}

const mark = (page, label, edge) => page.evaluate((m) => performance.mark(m), `fps:${label}:${edge}`);
/**
 * One measured window, `ms` long. An in-page action (`{ press }` or `{ click }`) runs in the same
 * task as the start mark, and a "shown" mark goes in two animation frames later, once the frame
 * with the response has been drawn: slots before it are the response time, slots after it the
 * motion. A Playwright action (a function, like the wheel) runs right after the start mark.
 */
async function measure(page, label, ms, action) {
  if (action && typeof action !== 'function') {
    await page.evaluate(
      ([l, a]) => {
        performance.mark(`fps:${l}:start`);
        if (a.press) {
          document.activeElement?.blur();
          for (const key of [].concat(a.press)) document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        } else {
          const el = a.text ? [...document.querySelectorAll(a.click)].find((b) => b.textContent.trim() === a.text) : document.querySelector(a.click);
          el.click();
        }
        // `shownWhen`: the response is done only once a heading with this text is on the page (the
        // new screen), so a lazy screen held back by React's reveal timer can't look instant.
        const ready = () => !a.shownWhen || [...document.querySelectorAll('h1')].some((h) => h.textContent.includes(a.shownWhen));
        const wait = () => (!ready() ? requestAnimationFrame(wait) : requestAnimationFrame(() => requestAnimationFrame(() => performance.mark(`fps-shown:${l}`))));
        wait();
      },
      [label, action],
    );
  } else {
    await mark(page, label, 'start');
    if (action) await action();
  }
  await page.waitForTimeout(ms);
  await mark(page, label, 'end');
}
/** Runs `fn` in the page right away (no Playwright actionability waits inside a window). */
const inPage = (page, fn, arg) => page.evaluate(fn, arg);
const press = (page, key) =>
  inPage(page, (k) => {
    document.activeElement?.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
  }, key);
const answerIs = (page, right) =>
  inPage(
    page,
    (want) => {
      const opts = [...document.querySelectorAll('main [data-option]')];
      const key = `${document.querySelector('main h2.t-question')?.textContent}|${opts.map((b) => b.querySelector('.flex-1')?.textContent).join('|')}`;
      const c = window.__answers?.[key] ?? 0;
      return 'abcd'[want ? c : (c + 1) % 4];
    },
    right,
  );
// The 3D desk: "live" once it is drawn, or "late" when it took too long and the still stayed with
// "Drop them again" (by design on a slow device).
const deskReady = (page) =>
  page
    .waitForFunction(
      () => {
        const st = document.querySelector('main .hero-stage');
        if (st?.dataset.live === 'true') return 'live';
        return st?.querySelector('.hero-drop') ? 'late' : null;
      },
      null,
      { timeout: 90000 },
    )
    .then((h) => h.jsonValue());
const motionReady = (page) => page.locator('html[data-motion="ready"]').waitFor({ timeout: 15000 });
// Practice's marble jar starts up once the page has been still for a moment (key presses restart
// the wait), so a setup that answers by keyboard waits for it: the answers are measured with the
// jar running (data-live: drawn, its marbles settled), its falling marble included, not with its
// start-up. No jar on this device: no wait.
const jarSettled = (page) =>
  page.waitForFunction(() => !document.querySelector('.jar-stage') || document.querySelector('.jar-stage[data-live="true"]'), null, { timeout: 20000 }).catch(() => {});
const nav = (page, name) => page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true }).click();
const toPractice = async (page) => {
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
};

const SCENARIOS = [
  {
    name: 'home-load',
    traceFromStart: true,
    run: async (page) => {
      await page.waitForFunction(() => performance.getEntriesByName('fps:home desk takes over (3D):start').length > 0, null, { timeout: 30000 });
      await deskReady(page);
      await page.waitForTimeout(1200); // the still fades out and the pieces fall into view
      await mark(page, 'home desk takes over (3D)', 'end');
    },
  },
  {
    name: 'home',
    viewport: { width: 1366, height: 560 }, // short, so Home scrolls
    setup: async (page) => {
      await deskReady(page);
      await page.locator('html[data-smooth-scroll="on"]').waitFor({ timeout: 15000 });
      await page.waitForSelector('main .hero-stage[data-frameloop="demand"]', { timeout: 30000 }).catch(() => {});
      await page.waitForTimeout(600);
    },
    run: async (page) => {
      await page.mouse.move(1300, 300); // off the desk: a pointer over it keeps the scene drawing
      await measure(page, 'home wheel scroll (Lenis)', 1700, async () => {
        for (let i = 0; i < 3; i++) {
          await page.mouse.wheel(0, 200);
          await page.waitForTimeout(90);
        }
      });
      await page.waitForTimeout(400);
      // The desk is in view now: drop the pieces again, then push them with the mouse.
      await measure(page, 'desk: drop them again', 1600, { click: 'main .hero-drop' });
      await page.waitForTimeout(400);
      const box = await page.locator('main .hero-stage').boundingBox();
      const y = Math.min(540, box.y + box.height * 0.55);
      await page.mouse.move(box.x + 40, y);
      await measure(page, 'desk: the mouse pushes the pieces', 1400, async () => {
        for (let i = 1; i <= 16; i++) {
          await page.mouse.move(box.x + 40 + (i * (box.width - 80)) / 16, y + Math.sin(i / 2) * 30);
          await page.waitForTimeout(50);
        }
      });
      await page.mouse.move(1300, 300);
      await page.waitForTimeout(400);
      await measure(page, INSTANT[0], 500, { click: 'header button', text: 'Settings' });
      await measure(page, INSTANT[1], 500, { press: 'Escape' });
    },
  },
  {
    name: 'practice',
    setup: async (page) => {
      await toPractice(page);
      await learnAnswers(page);
      await motionReady(page);
      await jarSettled(page);
      await page.waitForTimeout(1200);
    },
    run: async (page) => {
      await measure(page, 'answer right (check, explanation)', 1300, { press: await answerIs(page, true) });
      await press(page, 'Enter');
      await page.waitForTimeout(700);
      await measure(page, 'answer wrong (shake, explanation)', 800, { press: await answerIs(page, false) });
      await page.waitForTimeout(300);
      await measure(page, 'next question glides in', 600, { press: 'Enter' });
      for (let i = 0; i < 4; i++) {
        await page.waitForTimeout(250);
        await press(page, await answerIs(page, true));
        await page.waitForTimeout(400);
        await press(page, 'Enter');
      }
      await page.waitForTimeout(1200);
      await measure(page, 'streak of 5 (flame pop, sparks)', 1000, { press: await answerIs(page, true) });
    },
  },
  {
    name: 'sprint',
    setup: async (page) => {
      await toPractice(page);
      await learnAnswers(page);
      await motionReady(page);
      await nav(page, 'Sprint');
      await page.getByRole('button', { name: 'Start the sprint' }).click();
      await page.getByText('Question 1 of 30', { exact: true }).waitFor();
      await page.waitForTimeout(800);
    },
    run: async (page) => {
      await measure(page, 'sprint timer ring (2 ticks)', 2100);
      await measure(page, 'sprint answer and next', 500, { press: [await answerIs(page, true), 'Enter'] });
    },
  },
  {
    // Untimed custom test with answers shown right away: feedback, the corner's live count,
    // moving on, and the results.
    name: 'custom',
    setup: async (page) => {
      await toPractice(page);
      await learnAnswers(page);
      await motionReady(page);
      await nav(page, 'Custom test');
      await page.getByLabel('Number of questions').selectOption('10');
      await page.getByLabel('When to show answers').selectOption('INSTANT');
      await page.getByRole('checkbox', { name: /^Countdown timer/ }).uncheck();
      await page.getByLabel('Question source').selectOption('practice');
      await page.getByRole('button', { name: /^Start \d+-question test/ }).click();
      await page.getByText('Question 1 of 10', { exact: true }).waitFor();
      await page.locator('aside[aria-label="This test"]').waitFor();
      await page.waitForTimeout(1200);
    },
    run: async (page) => {
      await measure(page, 'custom: answer right (feedback, live count)', 1300, { press: await answerIs(page, true) });
      await measure(page, 'custom: next question', 600, { press: 'Enter' });
      for (let i = 0; i < 2; i++) {
        await press(page, await answerIs(page, true));
        await page.waitForTimeout(400);
        await press(page, 'Enter');
        await page.waitForTimeout(400);
      }
      await measure(page, 'custom: submit, results', 2000, { click: 'button', text: 'Submit test' });
    },
  },
  {
    // Practice in dark mode on the tablet layout: passages sit beside the question, so moving
    // between a passage question and a plain one changes the panel's width too.
    name: 'tablet-dark',
    viewport: { width: 1180, height: 820 },
    storage: { sfprep_theme: 'dark', sfprep_ui_layout: 'IPAD' },
    setup: async (page) => {
      await toPractice(page);
      await learnAnswers(page);
      await motionReady(page);
      await jarSettled(page);
      await page.waitForTimeout(1200);
    },
    run: async (page) => {
      await measure(page, 'tablet dark: answer right', 1300, { press: await answerIs(page, true) });
      for (let i = 1; i <= 4; i++) {
        await measure(page, `tablet dark: next question (${i})`, 600, { press: 'Enter' });
        await page.waitForTimeout(200);
        await press(page, await answerIs(page, i % 2 === 0));
        await page.waitForTimeout(500);
      }
    },
  },
  {
    name: 'results',
    setup: async (page) => {
      await toPractice(page);
      await learnAnswers(page);
      await motionReady(page);
      await nav(page, 'Sprint');
      await page.getByRole('button', { name: 'Start the sprint' }).click();
      await page.getByText('Question 1 of 30', { exact: true }).waitFor();
      await answerSprint(page, 26);
      await page.waitForTimeout(400);
    },
    run: async (page) => {
      await measure(page, 'results 26/30 (count-up, bars, confetti)', 3600, { click: 'button', text: 'Submit test' });
      await page.waitForTimeout(2500);
      await page.mouse.move(683, 400);
      await measure(page, 'results wheel scroll (Lenis)', 1700, async () => {
        for (let i = 0; i < 3; i++) {
          await page.mouse.wheel(0, 240);
          await page.waitForTimeout(90);
        }
      });
    },
  },
  {
    // The progress dashboard (step 8) with seven weeks of made-up study on both tracks.
    name: 'dashboard',
    viewport: { width: 1366, height: 700 },
    storage: { sfprep_progress_v1: JSON.stringify(richProgress()) },
    setup: async (page) => {
      await deskReady(page);
      await motionReady(page);
      await page.waitForTimeout(1200);
      // A pointer resting on the tab before the click, as with a real mouse: the dashboard's code
      // starts loading on pointer over (touch and keyboard focus do the same).
      await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Progress' }).hover();
      await page.waitForTimeout(400);
    },
    run: async (page) => {
      await measure(page, 'dashboard opens (blocks rise, chart fades in)', 900, { click: 'nav button', text: 'Progress', shownWhen: 'progress' });
      await page.locator('html[data-smooth-scroll="on"]').waitFor({ timeout: 15000 });
      await page.waitForTimeout(600);
      await measure(page, 'dashboard: score history to practice days', 600, { click: '[aria-label="Score history for"] button', text: 'Practice days' });
      await page.waitForTimeout(300);
      const group = page.getByRole('group', { name: /^Score history, / });
      await group.evaluate((el) => el.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(400);
      const chart = await group.boundingBox();
      await page.mouse.move(chart.x + 60, chart.y + 140);
      await measure(page, 'dashboard: chart readout follows the pointer', 900, async () => {
        for (let i = 1; i <= 8; i++) {
          await page.mouse.move(chart.x + 60 + (i * (chart.width - 120)) / 8, chart.y + 140);
          await page.waitForTimeout(60);
        }
      });
      await page.mouse.move(683, 300);
      await page.waitForTimeout(300);
      await measure(page, 'dashboard wheel scroll (Lenis)', 1700, async () => {
        for (let i = 0; i < 3; i++) {
          await page.mouse.wheel(0, 240);
          await page.waitForTimeout(90);
        }
      });
      await page.waitForTimeout(300);
      await measure(page, 'dashboard: accuracy to pace', 500, { click: '[aria-label="Show by section"] button', text: 'Pace' });
    },
  },
  {
    // The full HSPT test (step 9): opening the tab, the section clock, answering, the 60-question grid.
    name: 'full-test',
    setup: async (page) => {
      await motionReady(page);
      await page.waitForTimeout(1200);
      await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Full test' }).hover();
      await page.waitForTimeout(400);
    },
    run: async (page) => {
      await measure(page, 'full test: set-up opens', 600, { click: 'nav button', text: 'Full test', shownWhen: 'Full HSPT practice test' });
      await page.getByRole('button', { name: 'Start the full test' }).click();
      await page.getByText('Question 1 of 60', { exact: true }).waitFor();
      await page.waitForTimeout(800);
      await measure(page, 'full test: section clock (2 ticks)', 2100);
      await measure(page, 'full test: answer and next', 500, { press: ['b', 'Enter'] });
      await measure(page, 'full test: jump on the grid', 500, { click: 'nav[aria-label="Questions"] button', text: '40' });
    },
  },
  {
    // Step 10: every other screen she scrolls (native scrolling: Lenis is only on Home, the
    // dashboard and results), and the two screens whose code loads on first open.
    name: 'screens',
    viewport: { width: 1366, height: 700 },
    setup: async (page) => {
      await motionReady(page);
      await page.waitForTimeout(1200);
    },
    run: async (page) => {
      const wheel = (label) =>
        measure(page, label, 1500, async () => {
          for (let i = 0; i < 3; i++) {
            await page.mouse.wheel(0, 260);
            await page.waitForTimeout(90);
          }
        });
      const top = async () => {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.mouse.move(683, 400);
        await page.waitForTimeout(400);
      };
      // Practice, a reading question with its passage.
      await toPractice(page);
      await page.getByLabel('Topic').selectOption('Reading');
      await page.getByRole('region', { name: 'Passage' }).waitFor();
      await jarSettled(page);
      await top();
      await wheel('practice: scroll a passage question');
      // Custom test builder, opening it the first time (its code loads on pointer over the tab).
      await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Custom test' }).hover();
      await page.waitForTimeout(400);
      await measure(page, 'custom test builder opens (first time)', 600, { click: 'nav button', text: 'Custom test', shownWhen: 'Build your own' });
      await page.getByRole('heading', { name: /Build your own/ }).waitFor();
      await top();
      await wheel('custom test builder: scroll');
      await page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Import' }).hover();
      await page.waitForTimeout(400);
      await measure(page, 'import opens (first time)', 600, { click: 'nav button', text: 'Import', shownWhen: 'Import questions' });
      await page.getByRole('heading', { name: 'Import questions' }).waitFor();
      await page.getByText('Format, section names and an example').click();
      await top();
      await wheel('import: scroll');
      await nav(page, 'Full test');
      await page.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
      await top();
      await wheel('full test set-up: scroll');
    },
  },
  {
    // Adaptive Star practice (step 9): the answer, the level meter moving, the next question.
    name: 'adaptive',
    setup: async (page) => {
      await motionReady(page);
      await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click();
      await nav(page, 'Adaptive');
      await page.getByRole('button', { name: 'Start Star Math' }).click();
      await page.getByText(/^Question 1$/).waitFor();
      await page.waitForTimeout(1200);
    },
    run: async (page) => {
      for (let i = 1; i <= 3; i++) {
        await measure(page, `adaptive: answer, level moves (${i})`, 1000, { press: 'a' });
        await measure(page, `adaptive: next question (${i})`, 600, { press: 'Enter' });
      }
    },
  },
];

/**
 * FPS_DIAG=1: for each dropped slot, the main-thread work that overlapped it (8 ms or more),
 * by trace event and script, so a drop can be traced to its cause.
 */
const DIAG = process.env.FPS_DIAG === '1' || process.env.FPS_DIAG === '2';
// FPS_DIAG=2 also prints the main thread's timeline from 50 ms before each dropped slot to its end.
const DETAIL = process.env.FPS_DIAG === '2';
function timeline(events, main, slot, t0) {
  const SKIP = new Set(['RunTask', 'ThreadControllerImpl::RunTask', 'ThreadPool_RunTask']);
  return events
    .filter((e) => e.ph === 'X' && e.pid === main.pid && e.tid === main.tid && e.dur >= 300 && !SKIP.has(e.name) && e.ts < slot + SLOT && e.ts + e.dur > slot - 50000)
    .sort((a, b) => a.ts - b.ts)
    .slice(0, 60)
    .map((e) => {
      const d = e.args?.data || e.args?.beginData || {};
      const extra = [d.type, d.functionName, d.url && `${d.url.split('/').pop()}:${d.lineNumber ?? ''}`, e.args?.elementCount && `${e.args.elementCount} elements`, d.dirtyObjects && `${d.dirtyObjects} dirty`, d.totalObjects && `of ${d.totalObjects}`, d.layerId && `layer ${d.layerId}`]
        .filter(Boolean)
        .join(' ');
      return `      ${lpad(((e.ts - t0) / 1000).toFixed(1), 7)} ms  ${lpad((e.dur / 1000).toFixed(1), 5)} ms  ${e.name}${extra ? ` (${extra})` : ''}`;
    });
}
/**
 * JS samples from the trace's V8 profile (FPS_DIAG=2) between `from` and `to`, by the function
 * that was running and its nearest app callers. Use an unminified build for readable names.
 */
function samplesBetween(events, main, from, to) {
  const chunks = events.filter((e) => e.name === 'ProfileChunk' && e.pid === main.pid);
  const start = events.find((e) => e.name === 'Profile' && e.pid === main.pid && e.args?.data?.startTime !== undefined);
  if (!start || !chunks.length) return ['(no JS samples in the trace)'];
  const nodes = new Map();
  const parent = new Map();
  let t = start.args.data.startTime;
  const hits = new Map();
  for (const c of chunks.filter((x) => x.id === start.id)) {
    const p = c.args?.data?.cpuProfile || {};
    for (const n of p.nodes || []) {
      nodes.set(n.id, n);
      if (n.parent) parent.set(n.id, n.parent);
    }
    const deltas = c.args?.data?.timeDeltas || [];
    (p.samples || []).forEach((id, i) => {
      t += deltas[i] || 0;
      if (t < from || t > to) return;
      const chain = [];
      for (let cur = id; cur; cur = parent.get(cur)) {
        const f = nodes.get(cur)?.callFrame;
        if (!f || ['(root)', '(program)', '(idle)'].includes(f.functionName)) continue;
        chain.push(`${f.functionName || '(anon)'}${f.url ? ` ${f.url.split('/').pop()}:${f.lineNumber + 1}` : ''}`);
      }
      if (!chain.length) return;
      const key = chain.slice(0, 6).join(' < ');
      hits.set(key, (hits.get(key) || 0) + 1);
    });
  }
  return [...hits].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `      ${lpad(n, 3)} samples  ${k}`);
}
function diagnose(events, t0, t1, droppedSlots) {
  const main = events.find((e) => e.ph === 'M' && e.name === 'thread_name' && e.args?.name === 'CrRendererMain');
  if (!main) return [];
  if (DETAIL)
    return droppedSlots.flatMap((slot) => [
      `timeline before the slot at ${Math.round((slot - t0) / 1000)} ms:`,
      ...timeline(events, main, slot, t0),
      'JS samples in that time:',
      ...samplesBetween(events, main, slot - 50000, slot + SLOT),
    ]);
  const work = events.filter(
    (e) => e.ph === 'X' && e.pid === main.pid && e.tid === main.tid && e.dur >= 4000 && e.ts < t1 && e.ts + e.dur > t0 && e.name !== 'RunTask' && e.name !== 'ThreadControllerImpl::RunTask',
  );
  const tally = new Map();
  // With no main-thread work behind a drop, show the busiest work on the other threads
  // (compositor, raster workers, GPU) instead.
  const overlaps = (e, slot) => e.ts < slot + SLOT && e.ts + e.dur > slot;
  const mainHit = droppedSlots.some((slot) => work.some((e) => overlaps(e, slot)));
  if (!mainHit) {
    const names = new Map(events.filter((e) => e.ph === 'M' && e.name === 'thread_name').map((e) => [`${e.pid}:${e.tid}`, e.args?.name]));
    const other = events.filter((e) => e.ph === 'X' && e.dur >= 2000 && !(e.pid === main.pid && e.tid === main.tid) && droppedSlots.some((slot) => overlaps(e, slot)));
    for (const e of other) {
      const what = `[${(names.get(`${e.pid}:${e.tid}`) || 'thread').replace(/\d+$/, '')}] ${e.name}`;
      const t = tally.get(what) || { n: 0, ms: 0 };
      t.n++;
      t.ms = Math.max(t.ms, e.dur / 1000);
      tally.set(what, t);
    }
    return ['(no main-thread work of 4 ms or more; other threads:)', ...[...tally].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([what, t]) => `${what} (x${t.n}, up to ${t.ms.toFixed(1)} ms)`)];
  }
  for (const slot of droppedSlots) {
    for (const e of work) {
      if (e.ts < slot + SLOT && e.ts + e.dur > slot) {
        const d = e.args?.data || {};
        const what = d.functionName || d.url ? `${e.name} ${d.functionName || ''} ${(d.url || '').split('/').pop()}:${d.lineNumber ?? ''}` : e.name;
        const t = tally.get(what) || { n: 0, ms: 0 };
        t.n++;
        t.ms = Math.max(t.ms, e.dur / 1000);
        tally.set(what, t);
      }
    }
  }
  return [...tally].sort((a, b) => b[1].ms - a[1].ms).slice(0, 8).map(([what, t]) => `${what} (x${t.n}, up to ${t.ms.toFixed(1)} ms)`);
}

/** Replays the traced frames of each marked window against a 60 Hz screen. */
function analyze(events, loaf, timeOriginTs) {
  const marks = events.filter((e) => e.cat === 'blink.user_timing' && e.name?.startsWith('fps:'));
  const frames = events
    .filter((e) => e.name === 'PipelineReporter' && e.ph === 'b' && e.args?.frame_reporter)
    .map((e) => ({ ts: e.ts, state: e.args.frame_reporter.state }));
  const at = (name) => marks.find((m) => m.name === name)?.ts;
  const labels = [...new Set(marks.map((m) => m.name.replace(/^fps:/, '').replace(/:(start|end)$/, '')))];
  return labels.map((label) => {
    const t0 = at(`fps:${label}:start`);
    const t1 = at(`fps:${label}:end`);
    if (t0 === undefined || t1 === undefined) return { label, error: 'marks missing' };
    const slots = Math.floor((t1 - t0) / SLOT);
    // Slots until the response frame has been drawn (the "shown" mark; without one, until the
    // first new frame) are the response time: React drawing the answer or the new screen.
    // Drops after it are drops while things move.
    const shownTs = events.find((e) => e.cat === 'blink.user_timing' && e.name === `fps-shown:${label}`)?.ts;
    let active = 0;
    let dropped = 0;
    let late = 0;
    let responded = NO_ACTION.has(label); // nothing to respond to: every slot counts
    let responseUntil = t0;
    const droppedAt = [];
    for (let s = 0; s < slots; s++) {
      const a = t0 + s * SLOT;
      const inSlot = frames.filter((f) => f.ts >= a && f.ts < a + SLOT).map((f) => f.state);
      const shown = inSlot.includes('STATE_PRESENTED_ALL') || inSlot.includes('STATE_PRESENTED_PARTIAL');
      if (!responded) {
        if (shownTs !== undefined ? a + SLOT <= shownTs : !shown) {
          responseUntil = a + SLOT;
          continue;
        }
        responded = true;
        if (shownTs === undefined) responseUntil = a;
      }
      if (!inSlot.length || inSlot.every((st) => st === 'STATE_NO_UPDATE_DESIRED')) continue;
      active++;
      if (inSlot.includes('STATE_PRESENTED_ALL')) continue;
      if (shown) late++;
      else {
        dropped++;
        droppedAt.push(a);
      }
    }
    const causes = DIAG && droppedAt.length ? diagnose(events, t0, t1, droppedAt) : [];
    const when = droppedAt.map((a) => Math.round((a - t0) / 1000));
    // Long frames (page clock, ms) inside the window.
    const p0 = (t0 - timeOriginTs) / 1000;
    const p1 = (t1 - timeOriginTs) / 1000;
    const longs = loaf.filter((l) => l.start + l.dur > p0 && l.start < p1);
    const worst = longs.sort((a, b) => b.dur - a.dur)[0];
    return {
      label,
      ms: Math.round((t1 - t0) / 1000),
      active,
      dropped,
      late,
      response: NO_ACTION.has(label) ? null : Math.round((Math.max(responseUntil, shownTs ?? 0) - t0) / 1000),
      fps: active ? (60 * (active - dropped)) / active : null,
      longs: longs.length,
      worst,
      causes,
      when,
    };
  });
}

const lines = [];
const log = (s = '') => {
  console.log(s);
  lines.push(s);
};
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);

const browser = await chromium.launch({ channel: 'msedge', headless: true });
const problems = [];
log(`Frame rates, ${new Date().toISOString().slice(0, 16).replace('T', ' ')}, ${URL}`);
// The first traced page in a freshly started browser pays a one-time cost for starting tracing
// in the GPU process (one task of about 64 ms here, 2 to 4 dropped frames, with or without the
// app's animations). That is the measurement, not the app, so one throwaway traced load first.
{
  const warm = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await warm.addInitScript(pageSetup, [JSON.stringify(SEED)]);
  const page = await warm.newPage();
  await page.goto(URL);
  await deskReady(page);
  await browser.startTracing(page, { categories: ['benchmark', 'blink.user_timing'] });
  await page.reload();
  await deskReady(page);
  await page.waitForTimeout(500);
  await browser.stopTracing();
  await warm.close();
  log('(after one throwaway traced load: starting tracing costs the GPU process ~64 ms once)');
}
for (const rate of RATES) {
  log('');
  log(`== ${rate}x CPU ==`);
  log(`${pad('animation', 50)}${lpad('fps', 6)}${lpad('drop', 6)}${lpad('late', 6)}${lpad('response', 9)}  long (>=50 ms)`);
  for (const sc of SCENARIOS) {
    if (FILTER && !sc.name.includes(FILTER)) continue;
    const context = await browser.newContext({ viewport: sc.viewport || { width: 1366, height: 768 }, reducedMotion: 'no-preference' });
    await context.addInitScript(pageSetup, [JSON.stringify(SEED)]);
    // Per-scenario settings (theme, layout), written after pageSetup's defaults.
    if (sc.storage) await context.addInitScript((s) => Object.entries(s).forEach(([k, v]) => localStorage.setItem(k, v)), sc.storage);
    const page = await context.newPage();
    page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !LIB_NOTICES.test(m.text()) && problems.push(`${sc.name} ${rate}x: ${m.text()}`));
    page.on('pageerror', (e) => problems.push(`${sc.name} ${rate}x: ${e.message}`));
    const cdp = await context.newCDPSession(page);
    const categories = [
      'benchmark',
      'blink.user_timing',
      ...(DIAG ? ['devtools.timeline', 'disabled-by-default-devtools.timeline', '__metadata'] : []),
      ...(DETAIL ? ['disabled-by-default-v8.cpu_profiler'] : []),
    ];
    if (sc.traceFromStart) {
      // A first load warms up the browser (a freshly launched headless browser spends ~200 ms
      // starting its GPU process on the first frame, not CPU work and not what a Chromebook with
      // the browser open sees); the measured load is a reload, which plays the sequence again.
      await page.goto(URL);
      await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
      await page.waitForTimeout(1500);
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await browser.startTracing(page, { categories });
      await page.reload();
    } else {
      await page.goto(URL);
      await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
      await sc.setup?.(page); // at full speed: learning answers is slow work no one sees
      await cdp.send('Emulation.setCPUThrottlingRate', { rate });
      await page.waitForTimeout(500);
      await browser.startTracing(page, { categories });
    }
    await sc.run(page);
    await page.waitForTimeout(100);
    const trace = JSON.parse((await browser.stopTracing()).toString());
    const events = trace.traceEvents || trace;
    // Map the page clock to trace time with the navigation start mark.
    const { loaf, origin } = await page.evaluate(() => ({ loaf: window.__loaf || [], origin: performance.getEntriesByType('mark').map((m) => [m.name, m.startTime]) }));
    const firstMark = origin[0];
    const firstTs = events.find((e) => e.cat === 'blink.user_timing' && e.name === firstMark?.[0])?.ts;
    const timeOriginTs = firstTs !== undefined ? firstTs - firstMark[1] * 1000 : 0;
    if (DIAG) {
      // Which animations ran on the compositor, and why any could not.
      const anims = events.filter((e) => e.name === 'Animation' && e.args?.data);
      const failed = anims.filter((e) => e.args.data.compositeFailed);
      log(`  [${sc.name}] animation events: ${anims.length}, not composited: ${failed.length}`);
      for (const e of failed.slice(0, 6)) {
        const begin = anims.find((b) => b.id2?.local === e.id2?.local && b.ph === 'b') || anims.find((b) => b.id === e.id && b.ph === 'b');
        log(`    - ${begin?.args?.data?.name || begin?.args?.data?.nodeName || JSON.stringify(begin?.args?.data || {})} compositeFailed=${e.args.data.compositeFailed} ${JSON.stringify(e.args.data.unsupportedProperties || [])}`);
      }
    }
    for (const r of analyze(events, loaf, timeOriginTs)) {
      if (r.error) {
        log(`${pad(r.label, 50)} ${r.error}`);
        continue;
      }
      const long = r.longs ? `${r.longs}, worst ${r.worst.dur} ms (${r.worst.script})` : '-';
      const first = r.response === null ? '-' : `${r.response} ms`;
      const instant = INSTANT.includes(r.label);
      const fps = instant ? 'n/a' : r.fps === null ? 'idle' : r.fps.toFixed(1);
      log(`${pad(r.label, 50)}${lpad(fps, 6)}${lpad(instant ? '-' : r.dropped, 6)}${lpad(instant ? '-' : r.late, 6)}${lpad(first, 9)}  ${long}`);
      if (DIAG && r.dropped && !instant) {
        log(`    dropped at ms: ${r.when.join(' ')}`);
        for (const c of r.causes) log(`    - ${c}`);
      }
    }
    await context.close();
  }
}
await browser.close();
log('');
log(problems.length ? `console problems:\n  ${problems.join('\n  ')}` : 'console: no errors or warnings');
fs.mkdirSync('screenshots', { recursive: true });
fs.writeFileSync(OUT, `${lines.join('\n')}\n`);
console.log(`saved ${OUT}`);
