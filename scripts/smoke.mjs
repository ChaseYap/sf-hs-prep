// Click-through smoke test in a real browser (installed Microsoft Edge via playwright-core),
// run at normal speed and again under 6x CPU throttling.
//
//   npm run build && npm run preview     (in one terminal)
//   npm run smoke                        (in another)
//
// Never enters or sends an API key: Gemini is only checked for "opens the key drawer".
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { answerSprint, learnAnswers } from './answers.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const OUT = 'screenshots';
const PREFIX = process.env.SMOKE_PREFIX || 'smoke';
// SMOKE_DEVICE=celeron: a budget Chromebook's 4 cores and 8 GB. SMOKE_GPU=swiftshader: Chrome's
// software renderer instead of the GPU (no real graphics chip), which the app answers with the
// still of the desk.
const CELERON = process.env.SMOKE_DEVICE === 'celeron';
const SOFTWARE_GL = process.env.SMOKE_GPU === 'swiftshader';
const LAUNCH = { channel: 'msedge', headless: true, args: SOFTWARE_GL ? ['--use-angle=swiftshader', '--use-gl=angle', '--disable-gpu', '--enable-unsafe-swiftshader'] : [] };
const RATES = (process.env.SMOKE_RATES || '1,6').split(',').map(Number);
fs.mkdirSync(OUT, { recursive: true });

const KONAMI = ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a', 'Enter'];

// Import test data: 2 good questions, 1 broken (3 options), 1 copy of a built-in question.
const builtIn = JSON.parse(fs.readFileSync('src/data/items/hspt.json', 'utf8'))[0];
const IMPORT_BATCH = JSON.stringify([
  {
    section: 'Mathematics',
    difficulty: 'Standard',
    passage: null,
    prompt: 'Smoke test: what is 7 × 8?',
    options: ['54', '56', '58', '64'],
    correctIndex: 1,
    explanation: '7 × 8 = 56.',
    source: 'Smoke test',
  },
  {
    section: 'Verbal Skills',
    difficulty: 'Challenge',
    passage: null,
    prompt: 'Smoke test: which word most nearly means the same as SWIFT?',
    options: ['Quick', 'Heavy', 'Quiet', 'Narrow'],
    correctIndex: 0,
    explanation: 'Swift means quick.',
  },
  { section: 'Mathematics', difficulty: 'Standard', passage: null, prompt: 'Smoke test: broken item', options: ['1', '2', '3'], correctIndex: 0 },
  { ...builtIn, correctIndex: 0 },
], null, 2);

// Deprecation notices printed by three.js and Rapier themselves (library code, not ours).
const LIB_NOTICES = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;

const loaded = (page, pattern) => page.evaluate((src) => performance.getEntriesByType('resource').some((r) => new RegExp(src).test(r.name)), pattern.source);

async function run(rate) {
  const checks = [];
  const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });
  const browser = await chromium.launch(LAUNCH);
  const context = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  if (CELERON)
    await context.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 4 });
      Object.defineProperty(Navigator.prototype, 'deviceMemory', { get: () => 8 });
    });
  await context.addInitScript(() => {
    window.__longTasks = [];
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) window.__longTasks.push(Math.round(e.duration));
      }).observe({ type: 'longtask', buffered: true });
    } catch {}
  });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !LIB_NOTICES.test(m.text()) && problems.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  page.on('response', (res) => res.status() >= 400 && problems.push(`HTTP ${res.status()}: ${res.url()}`));
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const tag = `x${rate}`;
  const shot = (name, fullPage = false) => page.screenshot({ path: `${OUT}/${PREFIX}-${tag}-${name}.png`, fullPage });
  const timed = async (fn) => {
    const t = Date.now();
    await fn();
    return Date.now() - t;
  };
  // Screens change inside a view transition, a frame after the click: wait until the new one is in.
  const nav = async (name) => {
    const button = page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true });
    await button.click();
    await page.waitForFunction((el) => el.getAttribute('aria-current') === 'page', await button.elementHandle());
  };
  const cardText = () => page.getByText(/^Question \d+ of \d+$/).textContent();
  const nextBtn = () => page.getByRole('button', { name: 'Next question', exact: true });
  const sectionTag = () => page.locator('main [data-section-tag]').first().textContent();
  const homeReady = (p = page) => p.getByRole('heading', { level: 1, name: /^Get ready for the / }).waitFor();
  // The desk hero: "live" once the 3D scene is drawn, "late" when it was too slow and the still
  // stayed with "Drop them again" (by design on a slow device), never stuck in between.
  const heroState = (p = page) =>
    p
      .waitForFunction(
        () => {
          const st = document.querySelector('main .hero-stage');
          if (!st) return null;
          if (st.dataset.stillOnly === 'true') return 'still';
          if (st.dataset.live === 'true') return 'live';
          return st.querySelector('.hero-drop') ? 'late' : null;
        },
        null,
        { timeout: 20000 },
      )
      .then((h) => h.jsonValue());
  // The results tally: "Right answers in all" with the total and "(+N here)".
  // Home's "right answers in all" number (the screen-reader copy, so a count-up can't race it).
  const homeRight = () =>
    page.locator('main dt', { hasText: 'Right answers' }).locator('xpath=following-sibling::dd//span[contains(@class,"sr-only")]').first().textContent().then(Number);
  const tally = () =>
    page
      .locator('main p', { hasText: /^Right answers in all$/ })
      .locator('xpath=following-sibling::p[1]')
      .textContent()
      .then((t) => t.replace(/\s+/g, ' ').trim());
  const progress = () =>
    page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('sfprep_progress_v1') || '{"days":{},"sessions":[],"marbles":{}}');
      const marbles = Object.values(p.marbles || {}).reduce((a, b) => a + b, 0);
      const answered = Object.values(p.days || {}).reduce((a, d) => a + d.answered, 0);
      return { marbles, answered, sessions: (p.sessions || []).map((s) => s.kind), goal: p.goal, jarLog: p.jarLog || '' };
    });

  try {
    // ---- load: opens on Home
    const loadMs = await timed(async () => {
      await page.goto(URL);
      await homeReady();
    });
    check('home: the hero still is there from the first paint', await page.locator('main .hero-stage img.hero-still').first().isVisible());
    let hero = '';
    const heroMs = await timed(async () => {
      hero = await heroState();
    });
    const canvases = await page.locator('main .hero-stage canvas').count();
    check(
      SOFTWARE_GL ? 'home: no real GPU, so the still of the desk stays and no 3D code loads' : 'home: the 3D desk goes live (WebGL canvas), or keeps the still with "Drop them again" when slow',
      SOFTWARE_GL ? hero === 'still' && canvases === 0 && !(await loaded(page, /DeskScene|JarScene|rapier/)) : hero === 'live' ? canvases === 1 : rate > 1 && canvases === 0,
      `${hero} after ${heroMs} ms`,
    );
    const goalBar = page.getByRole('progressbar', { name: 'Daily goal' });
    check('home: opens on Home with today\'s goal', (await goalBar.getAttribute('aria-valuenow')) === '0' && (await goalBar.getAttribute('aria-valuemax')) === '30' && (await page.getByText('30 more to reach your goal.').count()) === 1);
    check('home: no right answers yet', (await homeRight()) === 0 && (await page.getByText('right answers in all', { exact: true }).count()) === 1);
    check('home: no streak yet', (await page.getByText('Answer one question today to start a streak.').count()) === 1);
    check('home: the load sequence plays on the first Home of a visit', (await page.locator('main .intro-line').count()) === 2 && (await page.locator('main .intro-item').count()) === 4);
    const homeLenis = await page.locator('html.lenis[data-smooth-scroll="on"]').waitFor({ timeout: 8000 }).then(() => true, () => false);
    check('home: Lenis smooth scrolling is on', homeLenis);

    // ---- infinite practice (keyboard)
    const practiceMs = await timed(async () => {
      await page.getByRole('region', { name: 'Two tests, one place' }).getByRole('button', { name: /^HSPT/ }).click();
      await page.getByText(/^Question \d+ of \d+$/).waitFor();
    });
    check('home: the HSPT track row opens practice', (await page.getByRole('heading', { name: 'Practice, HSPT' }).count()) === 1);
    check('practice: Lenis is gone, scrolling is native', (await page.locator('html.lenis, html[data-smooth-scroll]').count()) === 0);
    const source = await page.locator('main').getByText(/^(Practice \(original\)|AI-generated|Imported)$/).first().textContent();
    check('practice: card shows an honest source tag', source === 'Practice (original)', source);
    const c1 = await cardText();
    const p0 = await progress();
    const answerMs = await timed(async () => {
      await page.keyboard.press('a');
      await nextBtn().waitFor();
    });
    const right = (await page.getByText(/^Not quite\. The answer is [A-D]\.$/).count()) === 0;
    check('practice: A answers and shows the explanation', (await page.getByText(right ? /^Correct$/ : /^Not quite/).count()) >= 1);
    check('practice: right/wrong shown with words, not only color', (await page.getByText(/^(Correct|Your answer)$/).count()) >= 1);
    const cornerText = await page.getByText(/^\d+ of 1 right, best run \d+$/).textContent();
    check('practice: corner counter updates', cornerText.startsWith(right ? '1 of 1' : '0 of 1'), cornerText);
    const p1 = await progress();
    check('progress: answer is logged for today', p1.answered === p0.answered + 1, `${p0.answered} -> ${p1.answered}`);
    check('progress: right answers go up only for a right answer', p1.marbles - p0.marbles === (right ? 1 : 0), `${right ? 'right' : 'wrong'}, right answers ${p0.marbles} -> ${p1.marbles}`);
    const letter = { 'Verbal Skills': 'V', 'Quantitative Skills': 'Q', Reading: 'R', Mathematics: 'M', Language: 'L' }[await sectionTag()];
    check(
      "progress: a right answer adds its subject's letter to the jar's log",
      right ? p1.jarLog === (p0.jarLog + letter).slice(-60) : p1.jarLog === p0.jarLog,
      `${letter}: ${JSON.stringify(p0.jarLog)} -> ${JSON.stringify(p1.jarLog)}`,
    );
    // The marble jar: live 3D beside the question on a real GPU (rate 1); none without one.
    const jarLive = await page.locator('.jar-stage[data-live="true"]').waitFor({ timeout: 15000 }).then(() => true, () => false);
    if (SOFTWARE_GL) check('practice: no real GPU, so the visit stats show without the 3D jar and no jar code loads', (await page.locator('.jar-stage').count()) === 0 && !(await loaded(page, /JarScene|rapier/)));
    else if (rate === 1) check('practice: the 3D marble jar goes live beside the question, open, with its color key', jarLive && (await page.locator('.jar-stage[data-lid="open"]').count()) === 1 && (await page.locator('.jar-key li').count()) >= 5);
    const corner = 'aside[aria-label="This visit"]';
    const inRow = await page.locator(corner).getByText(/^\d+ in a row$/).textContent();
    check('practice: the corner shows the run of right answers', inRow === `${right ? 1 : 0} in a row`, inRow);
    const nextMs = await timed(async () => {
      await page.keyboard.press('Enter');
      await nextBtn().waitFor({ state: 'detached' });
    });
    const c2 = await cardText();
    check('practice: Enter goes to the next question', c1 !== c2, `${c1} -> ${c2}`);

    // ---- topic filter + click to answer
    await page.getByLabel('Topic').selectOption('Mathematics');
    const tag1 = await sectionTag();
    check('practice: topic filter shows only that section', tag1 === 'Mathematics', tag1);
    await page.waitForTimeout(1600); // so this answer has measurable study time
    await page.locator('[data-option="1"]').click();
    await nextBtn().waitFor();
    check('practice: clicking an option answers it', true);
    const mathSec = await page.evaluate(() => {
      const p = JSON.parse(localStorage.getItem('sfprep_progress_v1'));
      return Object.values(p.days).at(-1).sec?.Mathematics?.s;
    });
    check('progress: practice time is measured per answer', mathSec >= 1 && mathSec <= 4, `${mathSec} s for a ~1.6 s answer`);
    await shot('practice');

    // ---- sprint
    await nav('Sprint');
    await page.getByRole('button', { name: /Start the sprint/ }).click();
    await page.getByText('Question 1 of 30', { exact: true }).waitFor();
    await page.keyboard.press('b');
    check('sprint: B selects option B', (await page.locator('[data-option="1"]').getAttribute('aria-pressed')) === 'true');
    await page.keyboard.press('Enter');
    await page.getByText('Question 2 of 30', { exact: true }).waitFor();
    check('sprint: Enter goes to the next question', true);
    await page.keyboard.press('3');
    await page.getByRole('button', { name: /^Question 10,/ }).click();
    await page.getByText('Question 10 of 30', { exact: true }).waitFor();
    check('sprint: grid navigator jumps', true);
    const answeredLabel = await page.getByRole('button', { name: /^Question 2,/ }).getAttribute('aria-label');
    check('sprint: grid marks answered questions', answeredLabel.endsWith('answered'), answeredLabel);
    check('sprint: the timer ring glides between ticks', (await page.locator('svg circle[style*="stroke-dashoffset"]').count()) === 1);
    const clockA = await page.getByRole('timer').textContent();
    await page.waitForTimeout(2300);
    const clockB = await page.getByRole('timer').textContent();
    check('sprint: clock counts down', clockA !== clockB, `${clockA} -> ${clockB}`);
    const p2 = await progress();
    await page.getByRole('button', { name: 'Submit test', exact: true }).click();
    const score = await page.getByRole('heading', { name: /^\d+ of 30$/ }).textContent();
    check('sprint: results show a score', /^\d+ of 30$/.test(score) && (await page.getByText(/^\d+% right$/).count()) === 1, score);
    check('sprint: review lists all 30', (await page.locator('main ol > li').count()) === 30);
    const reviewed = await page.locator('main ol > li').allTextContents();
    check('sprint: no question repeats', new Set(reviewed).size === 30, `${new Set(reviewed).size} distinct`);
    const sprintSections = new Set(await page.locator('main ol > li [data-section-tag]').allTextContents());
    check('sprint: covers all 5 HSPT sections', sprintSections.size === 5, [...sprintSections].join(', '));
    const p3 = await progress();
    const sprintRight = Number(await page.locator('main h2.t-display .sr-only').textContent()); // the visible number may still be counting up
    check('progress: finished sprint logged once', p3.sessions.filter((k) => k === 'sprint').length === 1 && p3.answered === p2.answered + 2, `answered ${p2.answered} -> ${p3.answered}`);
    check('progress: the sprint\'s right answers are saved', p3.marbles - p2.marbles === sprintRight, `+${p3.marbles - p2.marbles} saved, ${sprintRight} right`);
    const sprintTally = await tally();
    check('results: right answers in all, and how many this sprint added', sprintTally === `${p3.marbles} (+${sprintRight} here)`, sprintTally);
    const showGroup = page.getByRole('group', { name: 'Show questions' });
    await showGroup.getByRole('button', { name: /^Wrong only/ }).click();
    const wrongShown = await page.locator('main ol > li').count();
    check('results: "Wrong only" lists just the misses', wrongShown === 30 - sprintRight, `${wrongShown} shown, ${30 - sprintRight} wrong`);
    await showGroup.getByRole('button', { name: /^All/ }).click();
    check('results: "All" brings every question back', (await page.locator('main ol > li').count()) === 30);
    // Lenis on results: the wheel eases over about a second, with no snapping; keys stay native.
    const resultsLenis = await page.locator('html.lenis[data-smooth-scroll="on"]').waitFor({ timeout: 8000 }).then(() => true, () => false);
    check('results: Lenis smooth scrolling is on', resultsLenis);
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.waitForTimeout(200);
    await page.mouse.move(683, 420);
    await page.mouse.wheel(0, 400);
    await page.waitForTimeout(150);
    const midY = await page.evaluate(() => Math.round(window.scrollY));
    await page.waitForTimeout(1500);
    const restY = await page.evaluate(() => Math.round(window.scrollY));
    check('results: the wheel scrolls smoothly and stops where it should', midY > 0 && midY < restY && Math.abs(restY - 400) <= 30, `${midY} px after 150 ms, ${restY} px at rest`);
    await page.evaluate(() => document.activeElement?.blur());
    await page.keyboard.press('End');
    await page.waitForTimeout(800);
    check('results: the End key still scrolls (native)', await page.evaluate(() => window.scrollY + innerHeight >= document.documentElement.scrollHeight - 4));
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.getByRole('button', { name: /Analyze with AI \(add key\)/ }).click();
    await page.getByRole('dialog').waitFor();
    check('AI button with no key opens the key drawer', true);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'detached' });
    check('key drawer closes with Escape', true);
    await nav('Home');
    await nav('Sprint');
    const backTally = await tally();
    check('results: coming back to the same results does not count them twice', backTally === sprintTally && (await progress()).marbles === p3.marbles, backTally);

    // ---- custom test from the built-in bank, instant feedback, untimed (so a corner counts live)
    await nav('Custom test');
    await page.getByLabel('Number of questions').selectOption('10');
    await page.getByLabel('When to show answers').selectOption('INSTANT');
    await page.getByRole('checkbox', { name: /^Countdown timer/ }).uncheck();
    const sources = await page.getByLabel('Question source').locator('option').allTextContents();
    check('custom: source filter lists the three honest sources', sources.some((s) => s.startsWith('Practice (original)')) && sources.some((s) => s.startsWith('Imported (0)')), sources.join(' | '));
    check('custom: no "Past-Exam Blueprints" toggle', (await page.getByText(/blueprint/i).count()) === 0);
    await page.getByLabel('Question source').selectOption('practice');
    await page.getByRole('button', { name: /^Start \d+-question test/ }).click();
    await page.getByText('Question 1 of 10', { exact: true }).waitFor();
    await page.keyboard.press('a');
    const bubble = await page.getByRole('button', { name: /^Question 1,/ }).getAttribute('aria-label');
    check('custom: instant feedback grades the answer', /correct|wrong/.test(bubble), bubble);
    await page.keyboard.press('b');
    const bubble2 = await page.getByRole('button', { name: /^Question 1,/ }).getAttribute('aria-label');
    check('custom: instant mode locks the first answer', bubble === bubble2);
    const customRight = bubble.endsWith('correct') ? 1 : 0;
    const soFar = await page.locator('aside[aria-label="This test"]').getByText(/right so far$/).textContent();
    check('custom: an untimed instant test counts right answers live in the corner', soFar === `${customRight} right so far`, soFar);
    await page.keyboard.press('Enter');
    await page.getByText('Question 2 of 10', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Submit test', exact: true }).click();
    await page.getByRole('heading', { name: 'Custom test results, HSPT' }).waitFor();
    check('custom: results screen', (await page.locator('main ol > li').count()) === 10);
    const customTally = await tally();
    check('custom: results add this test\'s right answers once', customTally === `${(await progress()).marbles} (+${customRight} here)`, customTally);
    await page.getByRole('button', { name: 'Build another test', exact: true }).click();
    await page.getByRole('heading', { name: /Build your own HSPT/ }).waitFor();
    check('custom: back to the builder', true);

    // ---- Home reflects the activity
    await nav('Home');
    await homeReady();
    const goalNow = await page.getByRole('progressbar', { name: 'Daily goal' }).getAttribute('aria-valuenow');
    const p4 = await progress();
    check('home: goal counts every mode', Number(goalNow) === Math.min(30, p4.answered), `${goalNow} on the bar, ${p4.answered} answered`);
    check('home: the load sequence plays once a visit, not on coming back', (await page.locator('main .intro-line, main .intro-item').count()) === 0);
    const rightShown = await homeRight();
    check('home: right answers in all match the saved total', rightShown === p4.marbles, `${rightShown} shown, ${p4.marbles} saved`);
    const streakShown = await page.locator('main dt', { hasText: 'Streak' }).locator('xpath=following-sibling::dd//span[contains(@class,"sr-only")]').first().textContent();
    check('home: streak shows 1 day', streakShown === '1' && (await page.getByText('day in a row', { exact: true }).count()) === 1, streakShown);
    const recent = await page.getByRole('region', { name: 'Recent' }).getByRole('listitem').allTextContents();
    check('home: recent lists practice, sprint and custom', ['Practice, HSPT', 'Sprint, HSPT', 'Custom test, HSPT'].every((r) => recent.some((t) => t.startsWith(r))), recent.join(' | '));
    await shot('home');

    // ---- import questions (and the Gemini section moved here)
    await nav('Import');
    await page.getByRole('heading', { name: 'Import questions' }).waitFor();
    check('import: "Ask Gemini for new questions" lives here', (await page.getByRole('heading', { name: 'Ask Gemini for new questions' }).count()) === 1);
    const box = page.getByLabel('Questions (JSON)');
    await box.fill('[\n  {"section": "Mathematics"}\n  {"section": "Reading"}\n]');
    await page.getByRole('button', { name: 'Check questions', exact: true }).click();
    const jsonErr = await page.getByText(/^This isn't valid JSON/).textContent();
    check('import: bad JSON names the line', jsonErr.includes('line 3'), jsonErr);
    await box.fill(IMPORT_BATCH);
    await page.getByRole('button', { name: 'Check questions', exact: true }).click();
    const summary = await page.getByText(/ready to import, /).textContent();
    check('import: counts ready, broken and duplicate questions', summary.replace(/\s+/g, ' ').trim() === '2 ready to import, 1 question with problems, 1 already in the bank', summary);
    check('import: explains what is wrong', (await page.getByText('"options" must have exactly 4 answers (found 3)').count()) === 1);
    await page.getByLabel('Name this set').fill('Smoke set');
    await page.getByRole('button', { name: 'Import 2 questions' }).click();
    await page.getByText(/^Imported 2 questions as "Smoke set"/).waitFor();
    check('import: saves the good questions', (await page.getByText('Smoke set', { exact: true }).count()) === 1);

    await nav('Practice');
    await page.getByLabel('Topic').selectOption('ALL'); // still on Mathematics from earlier
    await page.getByLabel('Source', { exact: true }).selectOption('imported');
    check('practice: Imported filter has the 2 imported questions', (await cardText()).endsWith('of 2'), await cardText());
    const impChips = page.locator('main').getByText('Imported', { exact: true });
    const impTitle = (await impChips.count()) === 1 ? await impChips.getAttribute('title') : 'missing';
    check('practice: imported card is tagged Imported', impTitle === null || impTitle === 'Source: Smoke test', String(impTitle));

    await page.reload();
    await homeReady();
    await nav('Practice');
    const afterReload = await page.getByLabel('Source', { exact: true }).locator('option[value="imported"]').textContent();
    check('import: questions are still there after a reload', afterReload === 'Imported (2)', afterReload);

    await nav('Import');
    await page.getByRole('button', { name: 'Remove Smoke set' }).click();
    await page.getByRole('button', { name: 'Yes, remove', exact: true }).click();
    await page.getByText('None yet.').waitFor();
    check('import: a set can be removed (with confirmation)', true);

    // ---- switch track
    await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click();
    await nav('Practice');
    const starTag = await sectionTag();
    check('Lowell Star track shows Star questions', starTag.startsWith('Star '), starTag);

    // ---- Konami HUD is off in a production build without ?dev=1
    const plainCard = await cardText();
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.waitForTimeout(300);
    check('production: Konami code does not open the HUD without ?dev=1', (await page.getByRole('complementary', { name: 'Developer test HUD' }).count()) === 0);
    check('production: B and A still answer normally without ?dev=1', (await nextBtn().count()) === 1 || (await cardText()) !== plainCard);
    check('production: HUD code is not downloaded without ?dev=1', !(await page.evaluate(() => performance.getEntriesByType('resource').some((r) => /DevHud/.test(r.name)))));

    // ---- with ?dev=1: B/A/Enter must not also answer or advance
    await page.goto(`${URL}${URL.includes('?') ? '&' : '?'}dev=1`);
    await homeReady();
    await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click(); // a reload starts on HSPT
    await nav('Practice');
    const before = await cardText();
    const p5 = await progress();
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.getByRole('complementary', { name: 'Developer test HUD' }).waitFor();
    check('Konami code opens the dev HUD', true);
    check('typing the code does not answer the question', (await nextBtn().count()) === 0);
    check('typing the code does not change the card', (await cardText()) === before);
    await page.getByRole('button', { name: 'Force right', exact: true }).click();
    await nextBtn().waitFor();
    check('HUD Force right answers correctly', (await page.getByText(/^Not quite/).count()) === 0 && (await page.getByText(/^Correct$/).count()) >= 1);
    await page.waitForTimeout(500);
    // "Forced answers count" is on by default: a forced right answer is saved like a real one.
    const p5b = await progress();
    check('HUD "Forced answers count" starts on', await page.getByRole('switch', { name: /Forced answers count/ }).isChecked());
    check('HUD Force right (counting) saves a right answer', p5b.marbles === p5.marbles + 1 && p5b.answered === p5.answered + 1, `right answers ${p5.marbles} -> ${p5b.marbles}`);
    check('HUD Force right (counting) shows in the corner', (await page.locator('aside[aria-label="This visit"]').getByText('1 in a row', { exact: true }).count()) === 1);
    // Switched off, forced answers make runs simulated again.
    await page.getByRole('switch', { name: /Forced answers count/ }).uncheck();
    await page.getByRole('button', { name: 'Strong, 26 of 30' }).click();
    await page.getByRole('heading', { name: '26 of 30' }).waitFor();
    check('HUD auto-finish shows 26 of 30', (await page.getByText('87% right', { exact: true }).count()) === 1);
    check('simulated results are labeled', (await page.getByText(/^Simulated:/).count()) === 1);
    check('simulated results have no right-answer tally', (await page.getByText('Right answers in all', { exact: true }).count()) === 0);
    // With the switch off, a real sprint touched by Force right becomes simulated too.
    await page.getByRole('button', { name: 'Start another sprint', exact: true }).click();
    await page.getByText('Question 1 of 30', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Force right', exact: true }).click();
    await page.getByText('Question 2 of 30', { exact: true }).waitFor();
    await page.getByRole('button', { name: 'Submit test', exact: true }).click();
    await page.getByRole('heading', { name: /^\d+ of 30$/ }).waitFor();
    check('a sprint with a HUD-forced answer is labeled simulated', (await page.getByText(/^Simulated:/).count()) === 1);
    const p6 = await progress();
    check('simulated HUD runs save no answers and no activity', p6.marbles === p5b.marbles && p6.answered === p5b.answered && p6.sessions.length === p5b.sessions.length, `right ${p5b.marbles} -> ${p6.marbles}, answered ${p5b.answered} -> ${p6.answered}`);

    // ---- HUD FPS counter (step 8)
    await page.getByRole('switch', { name: /FPS counter/ }).check();
    await page.locator('[data-fps-meter][data-fps]').waitFor({ timeout: 3000 });
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    await page.waitForTimeout(600);
    const fps = await page.locator('[data-fps-meter]').evaluate((el) => ({ fps: Number(el.dataset.fps), text: el.textContent }));
    check('HUD: FPS counter shows and stays after Hide', fps.fps > 20, fps.text);
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.getByRole('switch', { name: /FPS counter/ }).uncheck();
    check('HUD: FPS counter turns off', (await page.locator('[data-fps-meter]').count()) === 0);
    await page.getByRole('button', { name: 'Hide', exact: true }).click();

    // ---- progress dashboard (step 8): real work only, never the HUD runs above
    await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'HSPT' }).click();
    const dashMs = await timed(async () => {
      await nav('Progress');
      await page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
    });
    check('dashboard: opens for the chosen track', true, `${dashMs} ms`);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('sfprep_progress_v1')));
    const todaySaved = Object.values(saved.days).at(-1);
    check('dashboard data: answers saved per section with time', Object.keys(todaySaved.sec || {}).length >= 2 && todaySaved.seconds > 0, JSON.stringify(todaySaved.sec));
    check('dashboard data: the sprint row has its time', saved.sessions.find((s) => s.kind === 'sprint')?.seconds > 0);
    const answeredDd = await page.locator('dt', { hasText: 'Questions answered' }).locator('xpath=following-sibling::dd').textContent();
    const hsptSaved = Object.values(saved.days)
      .flatMap((d) => Object.entries(d.sec || {}))
      .filter(([s]) => !s.startsWith('Star '))
      .reduce((a, [, x]) => a + x.a, 0);
    check('dashboard: answered count matches the saved HSPT answers', Number(answeredDd) === hsptSaved && hsptSaved > 0, `${answeredDd} shown, ${hsptSaved} saved`);
    const historyChart = page.getByRole('group', { name: /^Score history, sprints/ });
    check('dashboard: sprint score history chart is drawn', (await historyChart.locator('circle').count()) === 1);
    await page.getByText('Show as a table').first().click();
    const sprintRows = await page.locator('table').first().locator('tbody tr').allTextContents();
    check('dashboard: score table lists the one real sprint, no HUD runs', sprintRows.length === 1 && sprintRows[0].includes(`${sprintRight} of 30`), sprintRows.join(' | '));
    await historyChart.focus();
    await page.keyboard.press('ArrowLeft');
    check('dashboard: keyboard reads the chart', /% right, \d+ of 30, /.test(await historyChart.locator('[aria-live]').textContent()));
    check('dashboard: one row per HSPT section', (await page.locator('#sections-title ~ ul > li').count()) === 5);
    const dashLenis = await page.locator('html.lenis[data-smooth-scroll="on"]').waitFor({ timeout: 8000 }).then(() => true, () => false);
    check('dashboard: Lenis smooth scrolling is on', dashLenis);
    await page.getByRole('group', { name: 'Show by section' }).getByRole('button', { name: 'Pace' }).click();
    // The smoke run answers at once, so most answers carry 0 seconds and pace may show "-".
    const paceRows = await page.locator('#sections-title ~ ul > li').allTextContents();
    check('dashboard: pace view shows seconds, not percents', paceRows.length === 5 && paceRows.every((t) => / s$|-$/.test(t)), paceRows.join(' | '));
    await nav('Home');
    await page.getByRole('button', { name: 'See all progress' }).click();
    await page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
    check('home: "See all progress" opens the dashboard', true);
    await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click(); // the steps below expect Star
    await page.getByRole('heading', { name: 'Lowell Star progress', level: 1 }).waitFor();
    check('dashboard: follows the track switch', (await page.locator('#sections-title ~ ul > li').count()) === 4);

    // ---- full HSPT test (step 9): set-up, sections, the clock, saving, results
    const track = (name) => page.getByRole('group', { name: 'Test track' }).getByRole('button', { name }).click();
    await track('HSPT');
    const simOpenMs = await timed(async () => {
      await nav('Full test');
      await page.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
    });
    check('full test: the tab opens its set-up', true, `${simOpenMs} ms`);
    const simRows = (await page.locator('main table tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
    check(
      'full test: five sections in order with the published counts and times',
      simRows.length === 5 && simRows[0] === 'Verbal Skills 60 16 min' && simRows[1] === 'Quantitative Skills 52 30 min' && simRows[3] === 'Mathematics 64 45 min',
      simRows.join(' | '),
    );
    // The built-in bank now fills every section; a thin bank (e.g. after a future cut) shows "N of 62, short".
    check('full test: every section has its full question count', /^Reading 62 /.test(simRows[2]) && /^Language 60 /.test(simRows[4]) && !simRows.some((r) => /short/.test(r)), `${simRows[2]} | ${simRows[4]}`);
    const langField = page.getByLabel('Language time limit, in minutes');
    await langField.fill('30');
    await langField.press('Enter');
    check('full test: Language time is a saved setting', (await page.evaluate(() => localStorage.getItem('sfprep_sim_language_min'))) === '30');
    await langField.fill('25');
    await langField.press('Enter');
    await page.getByRole('button', { name: 'Start the full test' }).click();
    await page.getByText('Question 1 of 60', { exact: true }).waitFor();
    check('full test: starts at the top of the page on section 1', (await page.evaluate(() => window.scrollY)) === 0 && (await page.getByText('Section 1 of 5').count()) === 1);
    for (const k of ['b', 'Enter', 'c', 'Enter', 'a', 'Enter']) await page.keyboard.press(k);
    await page.getByText('Question 4 of 60', { exact: true }).waitFor();
    check('full test: keys answer and move on', (await page.getByText('3 of 60 answered').count()) === 1);
    const simClock = () => page.getByRole('timer').textContent();
    const clockStart = await simClock();
    await page.waitForTimeout(2200);
    const clockLater = await simClock();
    check('full test: the section clock counts down from 16:00', clockStart.startsWith('1') && clockLater < clockStart, `${clockStart} -> ${clockLater}`);
    await nav('Home');
    await page.waitForTimeout(2200);
    await nav('Full test');
    await page.getByText('Question 4 of 60', { exact: true }).waitFor();
    const clockBack = await simClock();
    const toSec = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
    check('full test: the clock pauses off the screen', toSec(clockLater) - toSec(clockBack) <= 1, `${clockLater} -> ${clockBack}`);
    await page.reload();
    await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
    await nav('Full test');
    await page.getByText('Question 4 of 60', { exact: true }).waitFor({ timeout: 8000 }).catch(() => {});
    check('full test: a reload keeps her place and answers', (await page.getByText('Question 4 of 60', { exact: true }).count()) === 1 && (await page.getByText('3 of 60 answered').count()) === 1);
    await page.getByRole('button', { name: 'Finish section' }).first().click();
    check('full test: finishing with blanks asks first, and says guessing is free', (await page.getByText(/^57 questions are still blank\. Wrong answers cost nothing/).count()) === 1);
    await page.getByRole('button', { name: 'Finish anyway' }).click();
    await page.getByRole('heading', { name: 'Verbal Skills done' }).waitFor();
    check('full test: a break screen before the next section, no score yet', (await page.getByText(/You answered 3 of 60.*Scores come at the end/).count()) === 1);
    await page.getByRole('button', { name: 'Start Quantitative Skills' }).click();
    await page.getByText('Question 1 of 52', { exact: true }).waitFor();
    check('full test: section 2 has its own 30-minute clock', (await simClock()).startsWith('30:') || (await simClock()).startsWith('29:'), await simClock());
    await page.getByRole('button', { name: 'Previous' }).waitFor();
    check('full test: she can\'t go back to section 1', await page.getByRole('button', { name: 'Previous' }).isDisabled());
    for (const k of ['a', 'Enter', 'd']) await page.keyboard.press(k);
    await page.getByRole('button', { name: 'Finish section' }).first().click();
    await page.getByRole('button', { name: 'Finish anyway' }).click();
    await page.getByRole('heading', { name: 'Quantitative Skills done' }).waitFor();
    const p7 = await progress();
    await page.getByRole('button', { name: 'End the test here' }).click();
    await page.getByRole('heading', { name: 'HSPT practice test results' }).waitFor();
    // The visible number counts up; the screen-reader copy holds the final score.
    const simScore = `${await page.locator('main h2.t-display .sr-only').textContent()} of ${(await page.locator('main h2.t-display > span.t-title').textContent()).replace(/^of /, '')}`;
    check('full test: ending early grades the two sections taken (112 questions)', /^\d+ of 112$/.test(simScore), simScore);
    check('full test: results say these are raw scores', (await page.getByText(/These are raw scores/).count()) === 1);
    check('full test: time by section', (await page.locator('#sim-time-title ~ div tbody tr').count()) === 2);
    await page.getByRole('group', { name: 'Show questions' }).getByRole('button', { name: /^All 112/ }).click();
    // Odd-one-out questions share a prompt, so a question is its prompt plus its explanation.
    const simPrompts = await page.locator('main ol > li').evaluateAll((lis) =>
      lis.map((li) => `${li.querySelector('p.font-medium')?.textContent}|${li.querySelector('p.text-ink-muted')?.textContent}`),
    );
    check('full test: no question repeats', simPrompts.length === 112 && new Set(simPrompts).size === 112, `${new Set(simPrompts).size} distinct of ${simPrompts.length}`);
    const p8 = await progress();
    const simRight = Number(simScore.split(' ')[0]);
    check('progress: the full test is logged once, with its right answers', p8.sessions.filter((k) => k === 'full').length === 1 && p8.answered === p7.answered + 5 && p8.marbles - p7.marbles === simRight, `answered +${p8.answered - p7.answered}, right +${p8.marbles - p7.marbles}, ${simRight} right`);
    check('full test: nothing left saved once it is done', (await page.evaluate(() => localStorage.getItem('sfprep_sim_state_v1') === null && localStorage.getItem('sfprep_sim_questions_v1') === null)));
    // The HUD's simulated full test is labeled and never saved.
    for (const k of KONAMI) await page.keyboard.press(k);
    await page.getByRole('button', { name: 'Full HSPT test at the same rate' }).click();
    await page.getByRole('heading', { name: 'Full HSPT results' }).waitFor();
    await page.getByRole('button', { name: 'Hide', exact: true }).click();
    const p9 = await progress();
    check('HUD: a simulated full test is labeled and saves nothing', (await page.getByText(/^Simulated:/).count()) === 1 && p9.sessions.length === p8.sessions.length && p9.marbles === p8.marbles);
    await page.getByRole('button', { name: 'Set up another test' }).click();
    await page.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
    await nav('Progress');
    await page.getByRole('heading', { name: 'HSPT progress', level: 1 }).waitFor();
    await page.getByRole('group', { name: 'Score history for' }).getByRole('button', { name: 'Full tests' }).click();
    check('dashboard: full tests have their own score history', (await page.getByRole('group', { name: /^Score history, full tests/ }).locator('circle').count()) === 1);

    // ---- adaptive Star practice (step 9)
    await track('Lowell Star');
    await nav('Adaptive');
    await page.getByRole('heading', { name: 'Adaptive Star practice' }).waitFor();
    check('adaptive: Star Reading and Star Math, each starting at Level 2', (await page.getByText('Level 2 of 3').count()) === 2);
    const p10 = await progress();
    await page.getByRole('button', { name: 'Start Star Math' }).click();
    await page.getByText(/^Question 1$/).waitFor();
    const levelNow = async () => Number((await page.locator('main [role="status"]').first().textContent()).match(/Level (\d) of 3/)[1]);
    check('adaptive: the level indicator starts at Level 2', (await levelNow()) === 2);
    const moves = [];
    for (let i = 0; i < 6; i++) {
      const before = await levelNow();
      await page.keyboard.press('a');
      const verdict = (await page.getByText(/^(Right|Missed)[.,]/).textContent()).startsWith('Right');
      const after = await levelNow();
      moves.push(`${before}${verdict ? '+' : '-'}${after}`);
      const want = Math.max(1, Math.min(3, before + (verdict ? 1 : -1)));
      if (after !== want) check(`adaptive: level after ${verdict ? 'a right answer' : 'a miss'}`, false, moves.join(' '));
      if (i < 5) await page.keyboard.press('Enter');
    }
    check('adaptive: harder after a right answer, easier after a miss', true, moves.join(' '));
    const p11 = await progress();
    check('adaptive: her answers count as Star practice', p11.answered === p10.answered + 6, `${p10.answered} -> ${p11.answered}`);
    const finalLevel = await levelNow();
    const savedLevel = await page.evaluate(() => JSON.parse(localStorage.getItem('sfprep_adaptive_level_v1') || '{}').math);
    check('adaptive: the level is saved for next time', savedLevel === finalLevel, `${savedLevel} saved, ${finalLevel} shown`);
    await page.getByRole('button', { name: 'End session' }).click();
    await page.getByRole('heading', { name: 'Star Math session' }).waitFor();
    check('adaptive: the summary shows the session', (await page.getByText(`Next time, Star Math starts at Level ${finalLevel}.`).count()) === 1);
    await page.getByRole('button', { name: 'Choose a subject' }).click();
    await page.getByRole('heading', { name: 'Adaptive Star practice' }).waitFor();
    const mathCard = page.getByRole('region', { name: 'Star Math' });
    check('adaptive: Star Math now starts where she left off', (await mathCard.getByText('Where you left off').count()) === 1 && (await mathCard.getByText(`Level ${finalLevel} of 3`).count()) === 1);

    // ---- settings drawer: theme, layout, goal, focus handling
    const gear = page.getByRole('button', { name: 'Settings', exact: true });
    await gear.click();
    const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
    await dialog.waitFor();
    check('settings: focus moves into the drawer', await dialog.evaluate((d) => d.contains(document.activeElement)));
    await dialog.getByRole('button', { name: 'Dark' }).click();
    check('settings: dark mode', await page.evaluate(() => document.documentElement.classList.contains('dark')));
    await dialog.getByRole('button', { name: 'Tablet' }).click();
    check('settings: tablet layout', (await page.locator('[data-layout="tablet"]').count()) === 1);
    await dialog.getByLabel('Questions a day').selectOption('20');
    check('settings: the drawer scrolls natively (Lenis skips it)', await dialog.evaluate((d) => Boolean(d.closest('[data-lenis-prevent]'))));
    // Reduce animations: automatic until she chooses; her choice always wins.
    const sw = dialog.getByRole('switch', { name: 'Reduce animations' });
    const lowEnd = await page.evaluate(() => (navigator.hardwareConcurrency || 8) <= 2 || (navigator.deviceMemory || 8) <= 4);
    check(
      'settings: "Reduce animations" follows the device until she chooses',
      (await sw.isChecked()) === lowEnd && (await dialog.getByText(lowEnd ? /^On, because this device has/ : /^Off on this device\./).count()) === 1,
      lowEnd ? 'low-end device' : 'not a low-end device',
    );
    await sw.click();
    const savedChoice = await page.evaluate(() => localStorage.getItem('sfprep_reduce_motion'));
    const reducedNow = (await page.locator('[data-reduce-motion]').count()) === 1;
    check(
      'settings: switching it applies at once and is saved as her choice',
      reducedNow === !lowEnd && savedChoice === (lowEnd ? 'off' : 'on') && (await dialog.getByText('(your choice)').count()) === 1,
      `saved "${savedChoice}"`,
    );
    if (!lowEnd) check('settings: with reduced animations Lenis is off', (await page.locator('html.lenis, html[data-smooth-scroll]').count()) === 0);
    await dialog.getByRole('button', { name: 'Use the device setting', exact: true }).click();
    check(
      'settings: "Use the device setting" goes back to automatic',
      (await page.evaluate(() => localStorage.getItem('sfprep_reduce_motion'))) === null && (await sw.isChecked()) === lowEnd,
    );
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    check('settings: Escape closes and focus returns to Settings', await gear.evaluate((b) => b === document.activeElement));
    check('settings: goal saved', (await progress()).goal === 20);

    await nav('Practice');
    await page.getByLabel('Topic').selectOption('Star Reading: Inference & Craft');
    const passage = page.getByRole('region', { name: 'Passage' });
    await passage.waitFor();
    // The practice screen may still be animating in (it mounts fresh when coming from another
    // screen; slow under 6x): measure once two readings 150 ms apart agree.
    const boxes = async () => [await passage.boundingBox(), await page.locator('main h2').first().boundingBox()];
    let [pBox, qBox] = await boxes();
    for (let i = 0; i < 20; i++) {
      await page.waitForTimeout(150);
      const [p2, q2] = await boxes();
      const same = Math.abs(p2.x - pBox.x) < 0.5 && Math.abs(q2.x - qBox.x) < 0.5 && Math.abs(p2.width - pBox.width) < 0.5;
      [pBox, qBox] = [p2, q2];
      if (same) break;
    }
    const smallTargets = await page.evaluate(() =>
      [...document.querySelectorAll('main button, main select, header button, header select')]
        .filter((el) => el.offsetParent && el.getBoundingClientRect().height < 44)
        .map((el) => `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') || el.textContent || el.id).trim().slice(0, 30)}" ${Math.round(el.getBoundingClientRect().height)}px`),
    );
    check('tablet layout: buttons and selects are at least 44 px tall', smallTargets.length === 0, smallTargets.join('; '));
    check('tablet layout puts the passage beside the question',pBox.x + pBox.width <= qBox.x, `passage right ${Math.round(pBox.x + pBox.width)}, question left ${Math.round(qBox.x)}`);
    await shot('tablet-dark-passage');

    // ---- key drawer from Settings: show/hide (no key is ever saved or sent)
    await gear.click();
    await page.getByRole('button', { name: 'Add Gemini key', exact: true }).click();
    const input = page.getByLabel('Paste Google AI Studio key');
    await input.waitFor();
    check('settings: "Add Gemini key" opens the key drawer', (await page.getByRole('dialog').count()) === 1);
    check('key input starts hidden', (await input.getAttribute('type')) === 'password');
    await page.getByRole('button', { name: 'Show', exact: true }).click();
    check('Show reveals the key field', (await input.getAttribute('type')) === 'text');
    await page.keyboard.press('Escape');

    await nav('Home');
    check('home: goal change shows on Home', (await page.getByRole('progressbar', { name: 'Daily goal' }).getAttribute('aria-valuemax')) === '20');
    // The desk is WebGL, so its pixels can't be read back: ?dev=1 exposes the pieces instead.
    const darkHero = await heroState();
    const desk = darkHero === 'live' ? await page.evaluate(() => (window.__heroDesk?.() || []).length) : 0;
    const darkStill = await page.locator('main .hero-still-dark img').isVisible();
    check('home: the desk comes back in dark mode with all 24 pieces (or its dark still when slow or without a GPU)', darkHero === 'live' ? desk === 24 : (SOFTWARE_GL || rate > 1) && darkStill, `${darkHero}, ${desk} pieces, dark still ${darkStill}`);

    const longTasks = await page.evaluate(() => window.__longTasks);

    // ---- reduced motion: the still of the desk, and no 3D or physics code is downloaded
    const rmContext = await browser.newContext({ viewport: { width: 1366, height: 768 }, reducedMotion: 'reduce' });
    const rmPage = await rmContext.newPage();
    await rmPage.goto(URL);
    await homeReady(rmPage);
    await rmPage.waitForTimeout(1500);
    const rmPhysics = await loaded(rmPage, /DeskScene|rapier/);
    check(
      'reduced motion: the still of the desk, no 3D or physics code downloaded',
      (await rmPage.locator('main .hero-still').first().isVisible()) && (await rmPage.locator('main .hero-stage canvas').count()) === 0 && !rmPhysics,
    );
    check('reduced motion: no load sequence, and Lenis never downloaded', (await rmPage.locator('main .intro-line, main .intro-item').count()) === 0 && !(await loaded(rmPage, /smoothScroll/)));
    // Answering changes state at once: the panel is already its full size, nothing is moving.
    await rmPage.getByRole('button', { name: 'Practice', exact: true }).click();
    await rmPage.locator('[data-option="0"]').waitFor();
    await rmPage.waitForTimeout(1500); // Motion's code is in by now, so this tests the setting, not its absence
    await rmPage.evaluate(() => document.activeElement?.blur());
    await rmPage.keyboard.press('a');
    const still = await rmPage.evaluate(() => {
      const fb = document.querySelector('main [aria-live="polite"]');
      let panel = fb;
      while (panel && !panel.classList.contains('overflow-clip')) panel = panel.parentElement;
      if (!fb || !panel) return { clipped: true, moving: -1 };
      const moved = [panel, ...panel.querySelectorAll('*')].filter((el) => getComputedStyle(el).transform !== 'none');
      const what = moved.map((el) => `${el.tagName.toLowerCase()}.${String(el.className.baseVal ?? el.className).split(' ').slice(0, 3).join('.')} ${getComputedStyle(el).transform}`);
      return { clipped: fb.getBoundingClientRect().bottom > panel.getBoundingClientRect().bottom, moving: moved.length, what };
    });
    check('reduced motion: the explanation opens at once, nothing moves', !still.clipped && still.moving === 0, `clipped ${still.clipped}, ${still.moving} transformed ${still.what?.join('; ') || ''}`);
    check('reduced motion: Practice shows the visit stats without the 3D jar, and no jar code downloads', (await rmPage.locator('.jar-stage').count()) === 0 && !(await loaded(rmPage, /JarScene|rapier/)));
    await rmPage.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Sprint', exact: true }).click();
    await rmPage.getByRole('button', { name: 'Start the sprint' }).click();
    await rmPage.getByRole('timer').waitFor();
    check('reduced motion: the timer ring steps instead of gliding', (await rmPage.locator('svg circle[style*="stroke-dashoffset"]').count()) === 0);
    // Her "off" choice wins over the OS setting.
    await rmPage.getByRole('button', { name: 'Settings', exact: true }).click();
    const rmSwitch = rmPage.getByRole('switch', { name: 'Reduce animations' });
    check('reduced motion: the switch starts on and says why', (await rmSwitch.isChecked()) && (await rmPage.getByText('On, because this device asks for reduced motion.').count()) === 1);
    await rmSwitch.click();
    await rmPage.keyboard.press('Escape');
    check('reduced motion: her "off" choice wins over the OS setting', (await rmPage.locator('[data-reduce-motion]').count()) === 0 && (await rmPage.locator('svg circle[style*="stroke-dashoffset"]').count()) === 1);
    await rmContext.close();

    // ---- results celebration: confetti only for a real run at 80% or better, loaded on demand
    check('confetti: not loaded for runs under 80% or simulated runs', !(await loaded(page, /confetti/)));
    if (rate === RATES[0]) {
      // A low-end device (2 processor cores) starts with reduced animations.
      const leContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
      await leContext.addInitScript(() => Object.defineProperty(Navigator.prototype, 'hardwareConcurrency', { get: () => 2 }));
      const le = await leContext.newPage();
      await le.goto(URL);
      await homeReady(le);
      await le.waitForTimeout(1500);
      check(
        'low-end device (2 cores): animations start reduced, no load sequence, no Lenis, no 3D',
        (await le.locator('[data-reduce-motion]').count()) === 1 && (await le.locator('main .intro-line').count()) === 0 && !(await loaded(le, /smoothScroll|DeskScene|JarScene|rapier/)),
      );
      await leContext.close();

      const cfContext = await browser.newContext({ viewport: { width: 1366, height: 768 } });
      const cf = await cfContext.newPage();
      cf.on('pageerror', (e) => problems.push(`pageerror (confetti page): ${e.message}`));
      await cf.goto(URL);
      await cf.getByRole('button', { name: 'Practice', exact: true }).click();
      await cf.getByText(/^Question \d+ of \d+$/).waitFor();
      await learnAnswers(cf);
      await cf.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name: 'Sprint', exact: true }).click();
      await cf.getByRole('button', { name: 'Start the sprint' }).click();
      await cf.getByText('Question 1 of 30', { exact: true }).waitFor();
      const missed = await answerSprint(cf, 26);
      await cf.getByRole('button', { name: 'Submit test', exact: true }).click();
      await cf.getByRole('heading', { name: '26 of 30' }).waitFor();
      const counting = await cf.locator('main h2.t-display [aria-hidden="true"]').textContent();
      await cf.waitForFunction(() => performance.getEntriesByType('resource').some((r) => /confetti/.test(r.name)), null, { timeout: 5000 }).catch(() => {});
      const burst = await loaded(cf, /confetti/);
      const canvas = await cf.locator('body > canvas').count();
      check('results: the score counts up (screen readers get the final score)', Number(counting) < 26, `showed ${counting} first`);
      check('confetti: one burst for a real 26 of 30 (87%)', burst && canvas === 1 && missed === 0, `loaded ${burst}, ${canvas} canvas, ${missed} unknown answers`);
      await cfContext.close();
    }

    return { rate, checks, problems, loadMs, heroMs, hero, practiceMs, answerMs, nextMs, longTasks };
  } catch (err) {
    await shot('FAILURE').catch(() => {});
    check(`aborted: ${err.message.split('\n')[0]}`, false);
    return { rate, checks, problems };
  } finally {
    await browser.close();
  }
}

let failed = 0;
for (const rate of RATES) {
  const r = await run(rate);
  console.log(`\n=== CPU throttle ${rate}x ===`);
  for (const c of r.checks) {
    if (!c.ok) failed++;
    console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  [${c.detail}]` : ''}`);
  }
  if (r.loadMs !== undefined) {
    const lt = r.longTasks || [];
    console.log(`timing: home visible ${r.loadMs} ms, 3D desk ${r.hero} ${r.heroMs} ms later, first question ${r.practiceMs} ms, answer to feedback ${r.answerMs} ms, next question ${r.nextMs} ms`);
    console.log(`long tasks (>50 ms): ${lt.length}${lt.length ? `, max ${Math.max(...lt)} ms` : ''}`);
  }
  console.log(r.problems.length ? `console problems:\n  ${r.problems.join('\n  ')}` : 'console: no errors or warnings');
  if (r.problems.length) failed++;
}
process.exitCode = failed ? 1 : 0;
