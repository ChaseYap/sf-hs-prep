// Design screenshots for review (Edge via playwright-core), light and dark.
//
//   npm run build && npm run preview     (in one terminal)
//   node scripts/screens.mjs [prefix] [f2|f3|f4|f5|f6|all]   (in another; prefix defaults to "f2")
//
// "seeded" shots load a made-up progress record into this test browser only, so the counts,
// streak and recent list have something to show. It never touches a real browser profile.
import { chromium } from 'playwright-core';
import fs from 'node:fs';
import { answerSprint, learnAnswers } from './answers.mjs';
import { richProgress } from './seedProgress.mjs';

const URL = process.env.SMOKE_URL || 'http://localhost:4173/';
const OUT = 'screenshots';
const PREFIX = process.argv[2] || 'f2';
const SET = process.argv[3] || 'all'; // f2 (home, practice) | f3 (tests, results, import, drawers, HUD) | f4 (3D desk, tallies) | f5 (motion) | f6 (load sequence, animations setting) | all
fs.mkdirSync(OUT, { recursive: true });

const day = (offset) => {
  const d = new Date();
  d.setDate(d.getDate() - offset);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const SEEDED = {
  version: 1,
  goal: 30,
  days: { [day(0)]: { answered: 18, correct: 14 }, [day(1)]: { answered: 30, correct: 24 }, [day(2)]: { answered: 12, correct: 9 }, [day(3)]: { answered: 25, correct: 19 } },
  sessions: [
    { id: 'practice-HSPT-0', kind: 'practice', exam: 'HSPT', day: day(0), at: 4, answered: 18, correct: 14, total: 0 },
    { id: 'sprint-1', kind: 'sprint', exam: 'HSPT', day: day(1), at: 3, answered: 30, correct: 24, total: 30 },
    { id: 'custom-2', kind: 'custom', exam: 'STAR', day: day(2), at: 2, answered: 10, correct: 8, total: 10 },
    { id: 'practice-STAR-3', kind: 'practice', exam: 'STAR', day: day(3), at: 1, answered: 25, correct: 19, total: 0 },
  ],
  marbles: {
    'Verbal Skills': 14, 'Star Reading: Vocab in Context': 4, 'Quantitative Skills': 9, 'Star Math: Algebra & Functions': 3,
    Reading: 6, 'Star Reading: Inference & Craft': 2, Mathematics: 12, 'Star Math: Geometry & Data': 3, Language: 13,
  },
};

// A long-time user: 400 right answers (saved under "marbles", the record's name for them).
const FULL = { ...SEEDED, marbles: Object.fromEntries(Object.entries(SEEDED.marbles).map(([k, v]) => [k, v * 6])) };
// Seven weeks of study on both tracks, for the dashboard (scripts/seedProgress.mjs).
const RICH = richProgress();

// Deprecation notices printed by three.js and Rapier themselves (library code, not ours).
const LIB_NOTICES = /THREE\.Clock: This module has been deprecated|using deprecated parameters for the initialization function/;
const problems = [];
async function shoot({ name, theme, seeded = false, viewport = { width: 1366, height: 768 }, layout = 'COMPUTER', query = '', fullPage = false, clip, reducedMotion = 'no-preference', init, act }) {
  const browser = await chromium.launch({ channel: 'msedge', headless: true });
  const context = await browser.newContext({ viewport, deviceScaleFactor: clip ? 2 : 1, reducedMotion });
  if (init) await context.addInitScript(init);
  const seed = seeded === 'rich' ? RICH : seeded === 'full' ? FULL : seeded ? SEEDED : null;
  await context.addInitScript(
    ([t, l, p]) => {
      localStorage.setItem('sfprep_theme', t);
      localStorage.setItem('sfprep_ui_layout', l);
      if (p) localStorage.setItem('sfprep_progress_v1', p);
    },
    [theme, layout, seed ? JSON.stringify(seed) : null],
  );
  const page = await context.newPage();
  page.on('console', (m) => (m.type() === 'error' || m.type() === 'warning') && !LIB_NOTICES.test(m.text()) && problems.push(`${name}: ${m.text()}`));
  page.on('pageerror', (e) => problems.push(`${name}: ${e.message}`));
  await page.goto(URL + query);
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  await page.evaluate(() => document.fonts.ready);
  if (act) await act(page);
  // Static shots wait for animations to settle (the results count-up and bars take about 1.3 s).
  if (!act?.exact) await page.waitForTimeout(1600);
  // Whole-page shots grow the window to the page's height instead of Playwright's fullPage
  // capture, which leaves out an SVG chart whose fade-in ran on screen (a capture-only glitch:
  // a real resize draws it correctly).
  if (fullPage) {
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: viewport.width, height });
    await page.waitForTimeout(300);
  }
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}-${theme}.png`, clip });
  await browser.close();
  console.log(`saved ${OUT}/${PREFIX}-${name}-${theme}.png`);
}

const toPractice = async (page) => {
  await page.getByRole('button', { name: 'Practice', exact: true }).click();
  await page.getByText(/^Question \d+ of \d+$/).waitFor();
};
const answerWrong = async (page) => {
  await toPractice(page);
  // pick an option that is not the right one: try A, and if that was right, the next card's B
  await page.locator('[data-option="0"]').click();
  if ((await page.getByText(/^Not quite/).count()) === 0) {
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.locator('[data-option="1"]').click();
  }
  await page.getByRole('button', { name: 'Next question' }).waitFor();
};
const readingPassage = async (page) => {
  await toPractice(page);
  await page.getByLabel('Topic').selectOption('Reading');
  await page.getByRole('region', { name: 'Passage' }).waitFor();
};

const nav = (page, name) => page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true }).click();
const sprintRunning = async (page) => {
  await nav(page, 'Sprint');
  await page.getByRole('button', { name: 'Start the sprint' }).click();
  await page.getByText('Question 1 of 30', { exact: true }).waitFor();
  for (const k of ['b', 'Enter', 'c', 'Enter', 'a', 'Enter', 'd', 'Enter']) await page.keyboard.press(k);
  await page.getByText('Question 5 of 30', { exact: true }).waitFor();
};
const sprintResults = async (page) => {
  await sprintRunning(page);
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press(['a', 'b', 'c', 'd'][i % 4]);
    await page.keyboard.press('Enter');
  }
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.getByRole('heading', { name: /^\d+ of 30$/ }).waitFor();
};
const resultsReview = async (page) => {
  await sprintResults(page);
  await page.getByRole('heading', { name: 'Review' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => window.scrollBy(0, -16));
};
const customInstant = async (page) => {
  await nav(page, 'Custom test');
  await page.getByLabel('When to show answers').selectOption('INSTANT');
  await page.getByLabel('Number of questions').selectOption('10');
  await page.getByRole('button', { name: /^Start \d+-question test/ }).click();
  await page.getByText('Question 1 of 10', { exact: true }).waitFor();
  for (const k of ['a', 'Enter', 'b', 'Enter', 'c', 'Enter', 'a']) await page.keyboard.press(k);
};
const importChecked = async (page) => {
  await nav(page, 'Import');
  await page.getByLabel('Questions (JSON)').fill(
    JSON.stringify([
      { section: 'Mathematics', difficulty: 'Standard', passage: null, prompt: 'Screenshot: what is 9 × 6?', options: ['54', '56', '45', '63'], correctIndex: 0, explanation: '9 × 6 = 54.' },
      { section: 'Mathematics', difficulty: 'Standard', passage: null, prompt: 'Screenshot: broken item', options: ['1', '2', '3'], correctIndex: 0 },
    ], null, 2),
  );
  await page.getByRole('button', { name: 'Check questions' }).click();
  await page.getByText(/ready to import, /).waitFor();
};
const keyDrawer = async (page) => {
  await page.getByRole('button', { name: /^Add key/ }).click();
  await page.getByLabel('Paste Google AI Studio key').waitFor();
};
const hud = async (page) => {
  await toPractice(page);
  for (const k of ['ArrowUp', 'ArrowUp', 'ArrowDown', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ArrowLeft', 'ArrowRight', 'b', 'a', 'Enter']) await page.keyboard.press(k);
  await page.getByRole('complementary', { name: 'Developer test HUD' }).waitFor();
};

// ---- F.4 desk helpers. `exact` acts take the shot at the moment they return (mid-drop).
const exact = (fn) => Object.assign(fn, { exact: true });
/** Home with the 3D desk drawn and settled (or the still, if the scene was too slow). */
const homeDesk = async (page) => {
  await page
    .waitForFunction(() => {
      const st = document.querySelector('main .hero-stage');
      return st?.dataset.live === 'true' || Boolean(st?.querySelector('.hero-drop'));
    }, null, { timeout: 30000 })
    .catch(() => {});
  await page.waitForSelector('main .hero-stage[data-frameloop="demand"]', { timeout: 20000 }).catch(() => {});
  await page.waitForTimeout(300);
};
/** "Drop them again", shot `ms` later (mid-fall). */
const deskDrop = (ms) =>
  exact(async (page) => {
    await homeDesk(page);
    await page.locator('main .hero-stage').scrollIntoViewIfNeeded();
    await page.locator('main .hero-drop').click();
    await page.waitForTimeout(ms);
  });
/** Answers with A until one is right (her own answer), then waits `ms`. */
const practiceDrop = (ms) =>
  exact(async (page) => {
    await toPractice(page);
    for (let i = 0; i < 25; i++) {
      await page.locator('[data-option="0"]').click();
      await page.getByRole('button', { name: 'Next question' }).waitFor();
      if ((await page.getByText(/^Not quite/).count()) === 0) break;
      await page.getByRole('button', { name: 'Next question' }).click();
    }
    await page.waitForTimeout(ms);
  });
/** Sprint results (18 answered, A to D in turn), shot `ms` after they show. */
const resultsTally = (ms) =>
  exact(async (page) => {
    await sprintResults(page);
    await page.waitForTimeout(ms);
  });
const CORNER = { x: 1050, y: 640, width: 316, height: 128 };

// ---- F.5 motion helpers. Shots are taken mid-animation, so they wait for Motion's code first.
const motionReady = (page) => page.locator('html[data-motion="ready"]').waitFor({ timeout: 15000 });
/** Her own answer, picked by key: A until one is right (or wrong), then the shot `ms` later. */
const practiceAnswer = (want, ms) =>
  exact(async (page) => {
    await toPractice(page);
    await motionReady(page);
    for (let i = 0; i < 25; i++) {
      await page.keyboard.press('a');
      await page.getByRole('button', { name: 'Next question' }).waitFor();
      const right = (await page.getByText(/^Not quite/).count()) === 0;
      if (right === (want === 'right')) break;
      await page.getByRole('button', { name: 'Next question' }).click();
      await page.getByRole('button', { name: 'Next question' }).waitFor({ state: 'detached' });
      await page.waitForTimeout(400);
    }
    await page.waitForTimeout(ms);
  });
const nextGlide = (ms) =>
  exact(async (page) => {
    await practiceAnswer('wrong', 600)(page);
    await page.getByRole('button', { name: 'Next question' }).click();
    await page.waitForTimeout(ms);
  });
/** HUD Force right five times in practice: the fifth makes 5 in a row. */
const streakFive = (ms) =>
  exact(async (page) => {
    await hud(page);
    await motionReady(page);
    for (let i = 0; i < 5; i++) {
      await page.getByRole('button', { name: 'Force right' }).click();
      if (i < 4) await page.waitForTimeout(450);
    }
    await page.waitForTimeout(ms);
  });

/** A real sprint: the first `right` questions answered correctly, the rest wrong, then submitted. */
const sprintScoring = (right) => async (page) => {
  await toPractice(page);
  await learnAnswers(page);
  await nav(page, 'Sprint');
  await page.getByRole('button', { name: 'Start the sprint' }).click();
  await page.getByText('Question 1 of 30', { exact: true }).waitFor();
  const missing = await answerSprint(page, right);
  if (missing) console.log(`  (${missing} sprint questions were not learned)`);
  await page.getByRole('button', { name: 'Submit test' }).click();
  await page.getByRole('heading', { name: /^\d+ of 30$/ }).waitFor();
};
const resultsAt = (right, ms) =>
  exact(async (page) => {
    await sprintScoring(right)(page);
    await page.waitForTimeout(ms);
  });

// ---- F.6 helpers. Home's load sequence is held at its start as it begins, then shown at fixed
// times into it (the CSS animations paused and seeked), so each frame is the same every run.
function holdIntro() {
  const mo = new MutationObserver(() => {
    if (!document.querySelector('.intro-line')) return;
    mo.disconnect();
    for (const a of document.getAnimations()) if (a.animationName?.startsWith('intro-')) a.pause();
  });
  mo.observe(document, { childList: true, subtree: true });
}
const introAt = (ms) =>
  exact(async (page) => {
    await page.evaluate((t) => {
      for (const a of document.getAnimations()) if (a.animationName?.startsWith('intro-')) a.currentTime = t;
    }, ms);
    await page.waitForTimeout(120);
  });
const settingsOpen = (choose) => async (page) => {
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Settings', exact: true });
  await dialog.waitFor();
  if (choose) await dialog.getByRole('switch', { name: 'Reduce animations' }).click();
  await dialog.getByRole('group', { name: 'Animations' }).scrollIntoViewIfNeeded();
  await page.evaluate(() => document.activeElement?.blur());
};

// ---- Step 8: the progress dashboard, and the HUD's FPS counter.
const dashboard = async (page) => {
  await nav(page, 'Progress');
  await page.getByRole('heading', { name: /progress$/, level: 1 }).waitFor();
};
const dashboardStar = async (page) => {
  await page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click();
  await dashboard(page);
};
const dashboardPace = async (page) => {
  await dashboard(page);
  await page.getByRole('group', { name: 'Show by section' }).getByRole('button', { name: 'Pace' }).click();
};
/** Hovers the score chart's 5th dot from the end, so its readout shows. */
const dashboardReadout = async (page) => {
  await dashboard(page);
  const chart = page.getByRole('group', { name: /^Score history, / });
  await chart.scrollIntoViewIfNeeded();
  const box = await chart.boundingBox();
  await page.mouse.move(box.x + box.width * 0.7, box.y + 150);
  await page.waitForTimeout(100);
};
const dashboardTables = async (page) => {
  await dashboard(page);
  for (const s of await page.getByText('Show as a table').all()) await s.click();
};
const fpsCounter = async (page) => {
  await hud(page);
  await page.getByRole('switch', { name: /FPS counter/ }).check();
  await page.getByRole('button', { name: 'Hide' }).click();
  await page.locator('[data-fps-meter][data-fps]').waitFor();
};

// ---- Step 9: the full HSPT test and adaptive Star practice.
const fullSetup = async (page) => {
  await nav(page, 'Full test');
  await page.getByRole('heading', { name: 'Full HSPT practice test' }).waitFor();
};
/** Starts the whole test, or one section (`only`), and answers the first few with the keyboard. */
const fullRunning = (only = null, keys = ['b', 'Enter', 'c', 'Enter', 'a', 'Enter']) => async (page) => {
  await fullSetup(page);
  if (only) await page.getByLabel('Take').selectOption({ value: only });
  await page.getByRole('button', { name: only ? `Start ${only}` : 'Start the full test' }).click();
  await page.getByText(/^Question 1 of \d+$/).waitFor();
  for (const k of keys) await page.keyboard.press(k);
};
const fullConfirm = async (page) => {
  await fullRunning()(page);
  await page.getByRole('button', { name: 'Finish section' }).first().click();
  await page.getByRole('button', { name: 'Finish anyway' }).waitFor();
};
const fullBreak = async (page) => {
  await fullConfirm(page);
  await page.getByRole('button', { name: 'Finish anyway' }).click();
  await page.getByRole('heading', { name: 'Verbal Skills done' }).waitFor();
};
/**
 * The last minute of a section: starts Reading alone, then edits the saved clock to 45 s as the
 * page unloads (after the app's own save) and reloads, so the test comes back with 45 s left.
 */
const fullLowTime = async (page) => {
  await fullRunning('Reading', [])(page);
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    const edit = () => {
      const s = JSON.parse(localStorage.getItem('sfprep_sim_state_v1'));
      s.secondsLeft = 45;
      localStorage.setItem('sfprep_sim_state_v1', JSON.stringify(s));
    };
    // After the app's own saves, which run on both events.
    window.addEventListener('pagehide', edit);
    document.addEventListener('visibilitychange', edit);
  });
  await page.reload();
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  await nav(page, 'Full test');
  await page.getByText(/^Under a minute left/).waitFor();
};
const sectionResults = async (page) => {
  await fullRunning('Reading', [])(page);
  for (let i = 0; i < 7; i++) {
    await page.keyboard.press('abcd'[i % 4]);
    await page.keyboard.press('Enter');
  }
  await page.getByRole('button', { name: 'Finish section' }).first().click();
  // 55 questions are still blank, so the app asks first.
  await page.getByRole('button', { name: 'Finish anyway' }).click();
  await page.getByRole('heading', { name: 'Reading results' }).waitFor();
};
const fullResultsHud = async (page) => {
  await fullSetup(page);
  await hud(page);
  await page.getByRole('button', { name: 'Full HSPT test at the same rate' }).click();
  await page.getByRole('button', { name: 'Hide' }).click();
  await page.getByRole('heading', { name: 'Full HSPT results' }).waitFor();
};
const toStar = (page) => page.getByRole('group', { name: 'Test track' }).getByRole('button', { name: 'Lowell Star' }).click();
const adaptiveSetup = async (page) => {
  await toStar(page);
  await nav(page, 'Adaptive');
  await page.getByRole('heading', { name: 'Adaptive Star practice' }).waitFor();
};
/** Answers A until one is right (or `tries` run out), leaving the feedback and level move showing. */
const adaptiveRight = (tries = 8, subject = 'Star Math') => async (page) => {
  await adaptiveSetup(page);
  await page.getByRole('button', { name: `Start ${subject}` }).click();
  for (let i = 0; i < tries; i++) {
    await page.getByText(/^Question \d+$/).waitFor();
    await page.keyboard.press('a');
    await page.getByText(/^(Right|Missed)[.,]/).waitFor();
    if (((await page.getByText(/^Right[.,]/).count()) > 0 && i >= 2) || i === tries - 1) break;
    await page.keyboard.press('Enter');
  }
  await page.waitForTimeout(400);
};
const adaptiveSummary = async (page) => {
  await adaptiveSetup(page);
  await page.getByRole('button', { name: 'Start Star Math' }).click();
  for (let i = 0; i < 12; i++) {
    await page.getByText(/^Question \d+$/).waitFor();
    await page.keyboard.press('abcd'[i % 3]);
    await page.getByText(/^(Right|Missed)[.,]/).waitFor();
    if (i < 11) await page.keyboard.press('Enter');
  }
  await page.getByRole('button', { name: 'End session' }).click();
  await page.getByRole('heading', { name: 'Star Math session' }).waitFor();
};

if (SET === 'f9' || SET === 'all') {
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'full-setup', theme, fullPage: true, act: fullSetup });
    await shoot({ name: 'full-running', theme, act: fullRunning() });
    await shoot({ name: 'adaptive-setup', theme, act: adaptiveSetup });
    await shoot({ name: 'adaptive-answered', theme, act: adaptiveRight() });
    await shoot({ name: 'adaptive-summary', theme, fullPage: true, act: adaptiveSummary });
  }
  await shoot({ name: 'full-confirm', theme: 'light', act: fullConfirm });
  await shoot({ name: 'full-break', theme: 'light', act: fullBreak });
  await shoot({ name: 'full-low-time', theme: 'dark', act: fullLowTime });
  await shoot({ name: 'section-results', theme: 'light', fullPage: true, act: sectionResults });
  await shoot({ name: 'full-results-hud', theme: 'dark', query: '?dev=1', act: fullResultsHud });
  await shoot({ name: 'full-tablet', theme: 'light', layout: 'IPAD', viewport: { width: 1180, height: 820 }, act: fullRunning('Reading', []) });
  await shoot({ name: 'adaptive-phone', theme: 'light', viewport: { width: 390, height: 844 }, fullPage: true, act: adaptiveRight(4, 'Star Reading') });
}

if (SET === 'f8' || SET === 'all') {
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'dashboard', theme, seeded: 'rich', fullPage: true, act: dashboard });
    await shoot({ name: 'dashboard-empty', theme, act: dashboard });
  }
  await shoot({ name: 'dashboard-star', theme: 'light', seeded: 'rich', fullPage: true, act: dashboardStar });
  await shoot({ name: 'dashboard-pace', theme: 'dark', seeded: 'rich', fullPage: true, act: dashboardPace });
  await shoot({ name: 'dashboard-readout', theme: 'light', seeded: 'rich', act: dashboardReadout });
  await shoot({ name: 'dashboard-tables', theme: 'light', seeded: 'rich', fullPage: true, act: dashboardTables });
  await shoot({ name: 'dashboard-tablet', theme: 'light', seeded: 'rich', layout: 'IPAD', viewport: { width: 1180, height: 820 }, fullPage: true, act: dashboard });
  await shoot({ name: 'dashboard-phone', theme: 'light', seeded: 'rich', viewport: { width: 390, height: 844 }, fullPage: true, act: dashboard });
  await shoot({ name: 'home-progress-link', theme: 'light', seeded: 'rich' });
  await shoot({ name: 'fps-counter', theme: 'light', query: '?dev=1', act: fpsCounter });
  await shoot({ name: 'hud-fps-switch', theme: 'dark', query: '?dev=1', act: hud });
}

if (SET === 'f6' || SET === 'all') {
  for (const t of [100, 260, 420, 560]) await shoot({ name: `home-intro-${t}ms`, theme: 'light', seeded: 'full', init: holdIntro, act: introAt(t) });
  await shoot({ name: 'home-intro-560ms', theme: 'dark', seeded: 'full', init: holdIntro, act: introAt(560) });
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'home-after-intro', theme, seeded: 'full', act: homeDesk });
    await shoot({ name: 'settings-animations-auto', theme, act: settingsOpen(false) });
  }
  await shoot({ name: 'settings-animations-chosen-on', theme: 'light', act: settingsOpen(true) });
  await shoot({ name: 'settings-animations-os-reduce', theme: 'dark', reducedMotion: 'reduce', act: settingsOpen(false) });
  await shoot({ name: 'home-reduced-motion', theme: 'light', seeded: 'full', reducedMotion: 'reduce' });
}

if (SET === 'f5' || SET === 'all') {
  const OPTIONS = { x: 300, y: 250, width: 766, height: 440 };
  await shoot({ name: 'answer-right-drawing', theme: 'light', clip: OPTIONS, act: practiceAnswer('right', 90) });
  await shoot({ name: 'answer-wrong-shaking', theme: 'light', clip: OPTIONS, act: practiceAnswer('wrong', 70) });
  await shoot({ name: 'explanation-opening', theme: 'light', act: practiceAnswer('wrong', 300) });
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'answer-right-settled', theme, act: practiceAnswer('right', 900) });
    await shoot({ name: 'answer-wrong-settled', theme, act: practiceAnswer('wrong', 900) });
  }
  await shoot({ name: 'next-question-gliding', theme: 'light', act: nextGlide(90) });
  await shoot({ name: 'streak-5-sparks', theme: 'light', query: '?dev=1', act: streakFive(170) });
  await shoot({ name: 'streak-5-settled', theme: 'dark', query: '?dev=1', act: streakFive(900) });
  await shoot({ name: 'results-counting', theme: 'light', act: resultsAt(26, 250) });
  await shoot({ name: 'results-bars-filling', theme: 'light', act: resultsAt(26, 850) });
  await shoot({ name: 'results-confetti', theme: 'light', act: resultsAt(26, 1100) });
  await shoot({ name: 'results-confetti', theme: 'dark', act: resultsAt(26, 1100) });
  await shoot({ name: 'results-under-80-no-confetti', theme: 'light', act: resultsAt(20, 1100) });
  await shoot({ name: 'results-settled', theme: 'dark', act: resultsAt(26, 4500) });
  await shoot({ name: 'answer-wrong-reduced-motion', theme: 'light', reducedMotion: 'reduce', act: practiceAnswer('wrong', 60) });
}

if (SET === 'f4' || SET === 'all') {
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'home-desk', theme, seeded: true, act: homeDesk });
    await shoot({ name: 'results-tally', theme, seeded: true, act: resultsTally(1600) });
  }
  await shoot({ name: 'home-desk-dropping', theme: 'light', seeded: true, act: deskDrop(320) });
  await shoot({ name: 'home-desk-empty', theme: 'light', act: homeDesk });
  await shoot({ name: 'home-desk-reduced-motion', theme: 'light', seeded: true, reducedMotion: 'reduce' });
  await shoot({ name: 'corner-stats', theme: 'light', seeded: true, clip: CORNER, act: practiceDrop(600) });
  await shoot({ name: 'corner-stats', theme: 'dark', seeded: true, clip: CORNER, act: practiceDrop(600) });
}

if (SET === 'f2' || SET === 'all') {
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'home-seeded', theme, seeded: true });
    await shoot({ name: 'practice-question', theme, seeded: true, act: toPractice });
    await shoot({ name: 'practice-answered', theme, seeded: true, act: answerWrong });
    await shoot({ name: 'practice-passage', theme, seeded: true, act: readingPassage });
  }
  await shoot({ name: 'home-empty', theme: 'light' });
  await shoot({ name: 'settings', theme: 'dark', seeded: true, act: async (p) => p.getByRole('button', { name: 'Settings', exact: true }).click() });
  await shoot({ name: 'home-phone', theme: 'light', seeded: true, viewport: { width: 390, height: 844 } });
  await shoot({ name: 'practice-tablet', theme: 'light', seeded: true, layout: 'IPAD', viewport: { width: 1180, height: 820 }, act: readingPassage });
}

if (SET === 'f3' || SET === 'all') {
  for (const theme of ['light', 'dark']) {
    await shoot({ name: 'sprint-start', theme, act: (p) => nav(p, 'Sprint') });
    await shoot({ name: 'sprint-running', theme, act: sprintRunning });
    await shoot({ name: 'results', theme, act: sprintResults });
    await shoot({ name: 'results-review', theme, act: resultsReview });
    await shoot({ name: 'custom-builder', theme, act: (p) => nav(p, 'Custom test') });
    await shoot({ name: 'custom-instant', theme, act: customInstant });
    await shoot({ name: 'import-checked', theme, fullPage: true, act: importChecked });
    await shoot({ name: 'key-drawer', theme, act: keyDrawer });
    await shoot({ name: 'hud', theme, query: '?dev=1', act: hud });
  }
  await shoot({ name: 'sprint-running-tablet', theme: 'light', layout: 'IPAD', viewport: { width: 1180, height: 820 }, act: sprintRunning });
}

console.log(problems.length ? `console problems:\n  ${problems.join('\n  ')}` : 'console: no errors or warnings');
process.exitCode = problems.length ? 1 : 0;
