# Ninth

Get ready for ninth grade, one right answer at a time. Free practice for the HSPT and the Lowell Star tests (formerly "SF High School Prep").

**Try it:** https://sf-hs-prep-y5yz.netlify.app

HSPT and Lowell Star practice, rebuilt from the single-file app in `legacy/index.html`
as a Vite + React project for a budget Chromebook.

## Commands

```powershell
npm install          # once
npm run dev          # local dev server at http://localhost:5173
npm run build        # production build into dist/ (prints bundle sizes)
npm run preview      # serve dist/ at http://localhost:4173
npm run check        # checks every question and generator, prints coverage per section
npm run smoke        # click-through test in Edge at 1x and 6x CPU throttling (needs `npm run preview` running)
npm run audit        # accessibility audit of every screen (needs `npm run preview` running)
```

`npm run check` validates the built-in questions, works out every math answer independently
(and 3000 samples of each generator template), confirms no question repeats, and scans the code
and AI prompts for wording that would claim questions are "released", "official" or from a "real test".
It ends with the number of unique questions per section and which sections are too thin for a full
HSPT section. Set `CHECK_SAMPLES` to change the sample count.

`npm run smoke` drives the installed Microsoft Edge through `playwright-core` (no browser download)
and saves screenshots to `screenshots/`. It never enters or sends a Gemini key.
`node scripts/screens.mjs [prefix] [f2|f3|f4|f5|f6|f8|f9|all]` (with `npm run preview` running) saves design screenshots in
light and dark: `f2` is Home and Practice, `f3` is the sprint, results, custom test, Import, key drawer and HUD,
`f4` is Home's 3D desk (settled, dropping, empty) and the results tally, using a made-up progress
record inside the test browser only. `f5` catches the animations mid-way (answer feedback, the explanation
opening, the next question, streak sparks, the results count-up, bars and confetti). `f6` is Home's load
sequence at 100, 260, 420 and 560 ms, and the "Reduce animations" switch in each of its states.
`f8` is the progress dashboard (full, empty, Lowell Star, pace view, the chart readout, table views,
tablet and phone) and the HUD's FPS counter; it uses seven weeks of made-up study from
`scripts/seedProgress.mjs`. Whole-page shots grow the window to the page instead of Playwright's
full-page capture, which leaves out an SVG chart that faded in on screen.
`f9` is the full HSPT test (set-up, a running section, the finish check, a break, the last minute,
results, tablet) and adaptive Star practice (set-up, an answer with its level move, the summary, phone).
For the results shots, and for the smoke test's confetti check, the test browser first learns every
practice answer and then takes a sprint for real.

`node scripts/fps.mjs [name]` (with `npm run preview` running) measures every animation at 1x and 6x
CPU throttling and writes `screenshots/fps-report.txt`: frames a 60 Hz screen would show, dropped
frames, the time from her click or key to the first new frame, and long main-thread frames.
`FPS_RATES=6` picks the rates, `FPS_DIAG=1` lists the work behind each dropped frame (`FPS_DIAG=2` adds
the main thread's timeline and JS samples; use an unminified build for readable names), and `name`
runs only the scenarios whose name contains it (`home-load`, `home`, `practice`, `sprint`, `custom`,
`tablet-dark`, `results`, `dashboard`, `screens`, `full-test`, `adaptive`). `screens` scrolls the
screens the others don't (a reading question, the custom test builder, Import, the full test set-up) and
opens the two screens whose code loads on first use. A screen opening counts as shown only once its
heading is on the page, so a screen held back by React's reveal timer can't look instant.

`npm run desk3d` and `npm run jar3d` (with `npm run preview` running) check the two 3D scenes in Edge: Home's
desk, and Practice's marble jar (it goes live, marbles land inside, a right answer's marble falls from the top
of the window, the lid screws on and off, turning, stirring, a full jar sealing and the next one, the phone
layout, clearance from Netlify's badge, and the visit stats with no jar code for reduced motion and software
WebGL). They write `screenshots/desk3d-report.txt` and `screenshots/jar3d-report.txt`.

`node scripts/contrast.mjs` (with `npm run preview` running, the dashboard included) checks contrast with the WCAG formula in
light and dark: every token pair, then every piece of visible text and every field edge on each
screen against the color actually behind it. It writes `screenshots/contrast-report.txt` and exits
with 1 if anything fails.

`npm run audit` (`scripts/audit.mjs`, with `npm run preview` running) visits every screen and state:
Home, both drawers, practice, the sprint, the custom test, Import, the dashboard, the full test and
adaptive Star, plus the dev HUD. It runs four checks:
- **axe:** axe-core's WCAG 2.2 A/AA and best-practice rules, in light and dark.
- **Keyboard:** Tab from the top through each screen. Every control must be reached, show a focus ring
  and not sit behind the sticky header, and focus must stay inside an open drawer.
- **Targets:** every control at least 44 px on the tablet layout and 24 px on the computer layout.
- **Reflow:** no sideways scrolling at 320 px wide (400% zoom). Wide tables may scroll in their own box.

It writes `screenshots/audit-report.txt` and exits with 1 if anything fails. `AUDIT_ONLY=keyboard`
(or `axe`, `targets`, `reflow`) runs one check. axe-core is a dev dependency, used only by this script.

## Animation

Feedback animations use Motion (`motion/react`) through its small `m` components. The heavier animation and layout
code loads on its own once the first screen is up (`src/lib/motionFeatures.js`), and confetti loads only
when a results screen earns it. The shared pieces live in `src/components/anim.jsx`.

- Answers: the pick presses in, a right answer's check draws in, a wrong pick shakes. The explanation
  slides open as a layout animation of the question panel. The next question glides in.
- Timed tests keep only feedback: no layout animation, just a short fade between questions.
- Results: the score counts up, the section bars fill one by one, and a real run at 80% or better gets
  one small confetti burst. Revisiting the same results shows them finished.
- Home's load sequence plays once per visit, the first time Home shows: the headline and "Start
  practicing", then today's goal and streak, the tracks and the recent list rise in one sequence (700 ms in all). It is CSS (`.intro-*` in `src/index.css`).
  The 3D desk, Motion's features and smooth scrolling wait until it ends (`src/lib/introGate.js`), so
  nothing loads or runs while it plays.
- The progress dashboard's blocks rise in turn as it opens (400 ms in all), its chart lines fade in
  and the study-time columns grow from the baseline.
- Smooth scrolling (Lenis, `src/lib/smoothScroll.js`) runs on Home, the dashboard and results only, and starts once the
  page is idle. It is destroyed when she leaves those screens. Practice, tests, passages and drawers
  always scroll natively. Keyboard scrolling, find in page and zoom work as usual.
- **Reduce animations** (Settings, Animations) decides all of this. Left alone, it follows the device:
  on when the device asks for reduced motion, or when it has 2 or fewer processor cores or 4 GB or less
  of memory. Once she flips it, her choice wins until she picks "Use the device setting".
  With animations reduced, every Motion animation jumps to its end state, there is no load sequence or
  smooth scrolling, Home shows a still of the desk and Practice shows the visit's stats in place of the
  3D jar. Only brief color changes remain.

## Progress and settings

The app opens on Home: the 3D study desk, today's goal, the two tracks, the day streak and recent activity.
Practice answers, finished sprints and custom tests are logged in this browser (`sfprep_progress_v1`).
Every right answer adds a marble for its section. Runs simulated from the dev HUD, and any sprint or
custom test where the HUD forced an answer, are never logged and add no marbles.
Theme, animations, layout, the daily goal and the Gemini key are under Settings in the header.

Each day keeps answers, right answers and seconds per section. Practice time runs from the question
appearing to her answer (at most 3 minutes, and not while the tab is hidden); tests use their own
per-question clock. Days saved before the dashboard existed have no sections or time, and count in
totals only.

## Full HSPT test

The "Full test" tab (HSPT track) runs the five sections in test order, each separately timed:
Verbal Skills 60 questions in 16 min, Quantitative Skills 52 in 30, Reading 62 in 25, Mathematics 64 in 45,
and Language 60. The Language time limit couldn't be confirmed, so it is a setting on the set-up screen
(25 minutes by default, which makes the test about 2.5 hours as published; saved as `sfprep_sim_language_min`).
The numbers live in `src/config/exams.js`.

- No question appears twice in a test. Reading questions that share a passage come one after another.
- The built-in bank fills every section (Reading has 63 questions, Language 60). If a section ever runs
  short (say, after questions are removed), it runs with its time cut to keep the same pace, and the set-up
  screen says how many questions it still needs. Imported questions count as soon as they are added.
- Language has exactly 60 questions, so each full test uses all of them in a new order. Doing it twice
  will repeat Language questions. Importing more questions widens the pool.
- She can move only inside the running section. Finishing with blanks asks first, and in the last minute
  a reminder says wrong answers cost nothing. Between sections a break screen waits for her.
- The test in progress is saved in this browser (`sfprep_sim_questions_v1`, `sfprep_sim_state_v1`), so a
  reload or a closed tab picks up where she was. The clock runs only while the screen is showing.
- She can take one section alone, or end on a break and have the sections so far graded.
- Results are raw scores by section, with time used per section. The real HSPT's scaled scores and
  percentiles can't be worked out here, and the results say so. A finished test is saved as a "Full test"
  (its own line on the dashboard), and its right answers add marbles (at most 40 pour in; the rest are
  already in the jar).

## Adaptive Star practice

The same tab on the Lowell Star track is "Adaptive". Star Reading and Star Math are computer-adaptive, and
neither publishes item counts or time limits, so this practice is untimed and open-ended:

- Pick Star Reading or Star Math. A right answer moves the next question up a level, a miss moves it down.
  Levels 1 to 3 are the bank's difficulty tags (Standard, Challenge, Advanced), not Star scores.
- The level meter (three bars and "Level 2 of 3") and a small step line of the session show where she is.
  Each answer says which way the next question goes, and why.
- If her level has no unseen questions left, the nearest level fills in and the screen says so. Star Reading
  has 34 hand-written questions (5 at Level 1, 17 at Level 2, 12 at Level 3), so a long session can run out;
  Star Math has generated questions as well and doesn't.
- Each subject's next session starts at the level she finished on (`sfprep_adaptive_level_v1`).
- Her answers count as Star practice: marbles, the day's goal, the dashboard.
- The summary shows answers, the level path (with a table), and how she did at each level.

## Progress dashboard

The Progress tab (or "See all progress" on Home) shows the track chosen in the header:

- Totals: questions answered, percent right, average pace, and study time (both tracks).
- Work on next: the two sections she gets wrong most, once a section has 10 answers, each with a
  button that opens practice on that topic.
- Score history: one line of scores for sprints, custom tests, full tests (HSPT) or practice days (the latest 20).
- By section: accuracy or pace per section over the last 8 weeks, with a small trend line each.
- Study time: minutes per day for the last 14 days.

The charts are plain SVG (`src/components/charts.jsx`, no chart library). Hovering, or the arrow keys
when a chart has focus, reads out each point, and every chart has a "Show as a table" view. The
dashboard's code (`src/modes/Dashboard.jsx`, `src/lib/dashboardStats.js`) is its own file, fetched when
the pointer rests on the Progress tab, a finger touches it or it gets keyboard focus, so a click
renders it at once.

## The marble jar

Practice has a 3D glass mason jar beside the question (`src/components/jar/`, physics and sounds in
`src/lib/jar/`). Every right answer, in every mode, adds a marble; 40 fill a jar, and the next right
answer brings a fresh one. Each marble's color is its subject, named in a key by the jar: Verbal,
Quantitative, Reading, Math and Language (Star's reading and math count as Reading and Math). Progress
keeps the subjects of the last 60 right answers in order (`jarLog`); older marbles take their colors
from the per-section counts.

- The jar stands open with its cap beside it. A right answer's marble falls from the top of the window
  into the mouth and lands with a plink; the caption counts it once it lands. More than three at once drop in
  at the mouth instead.
- Moving the pointer through the open jar stirs the marbles (a sideways drag on touch).
- A click, or "Close lid", screws the cap on. Sealed, dragging (or "Turn over") turns the jar over and
  the marbles roll around inside; let go, it rights itself and opens again after a few quiet seconds.
  A full jar seals itself and stays sealed.
- The physics is Rapier (the same engine as Home's desk), run in the jar's own frame with an invisible
  ceiling at the rim, so a marble can't leave the glass whatever the stirring or turning.
- It loads on its own once the page has been still for a moment after Practice opens, draws only while
  something moves, and pauses off screen or in a hidden tab. Quality steps down (resolution, then a
  simpler glass) when frames run long.
- With reduced animations, on low-power devices and without a real GPU, Practice shows the visit's stats
  instead and the jar's code is never downloaded.

## Where questions come from

Every question carries one of three tags, shown on the card and usable as a filter:

| Tag | Source | Kept |
| --- | --- | --- |
| Practice (original) | `src/data/items/*.json` (hand-written) and `src/data/generators.js` (math templates) | In the app |
| Imported | Pasted or uploaded on the Import questions screen | This browser (localStorage), re-checked on load |
| AI-generated | Gemini, via "Ask Gemini for new questions" (Import screen) or an AI custom test | Until the page is closed or reloaded |

All three pass through one validator (`src/lib/items.js`): 4 different options, one `correctIndex`,
a passage for reading sections, no placeholder text. Gemini questions that fail are dropped, never patched.

The 267 hand-written questions are all original: none are actual HSPT or Star questions. They follow the
published section formats:
- Reading: vocabulary in a short phrase ("a **timid** kitten") plus passages with 4 or 5 questions each.
- Language: "find the sentence with the mistake, or D for No mistakes" (usage and spelling), plus
  choose-the-correct-sentence and composition questions.

Every math answer is solved again by `npm run check`. Reading passages that state facts (the 1906
earthquake, the transcontinental railroad, honeybee dances, octopus skin, Mae Jemison, hydrothermal vents,
school start times) stick to well-documented points.

## Sharing it as a link

The app is a static site: `npm run build` puts everything in `dist/`, and any static host can serve it.
`vite.config.js` sets `base: './'`, so the same `dist/` works at a site root or in a subfolder.
There is no server. Each browser keeps its own progress and its own Gemini key in localStorage, so the
person using the link starts fresh and adds her own key if she wants AI questions.

**Live site:** https://sf-hs-prep-y5yz.netlify.app, built by Netlify from this repository. Every push
to `main` rebuilds and publishes it; `netlify.toml` holds the build settings (`npm run build`, publish
`dist`, Node 24). A failed build leaves the last good version live. Older versions can be restored
from the project's Deploys page in Netlify.

Other ways to host it:

- **Netlify Drop** (quickest): open app.netlify.com/drop and drag the `dist` folder onto the page. To keep
  the link, sign in or create a free account when asked; then the site appears under your account and you
  can rename it (for example `something.netlify.app`).
- **Cloudflare Pages**: in a free Cloudflare account, Workers & Pages → Create → Pages → Upload assets,
  then upload `dist` (the folder or a zip). The link is `<project>.pages.dev`.
- **GitHub Pages**: push the project to a GitHub repository, build, and publish `dist/` (for example
  with the official "Deploy static content to Pages" workflow). The link is `<user>.github.io/<repo>/`.

With a drag-and-drop host, update the site by running `npm run build` again and uploading the new `dist/`.
The developer HUD stays hidden unless the address ends in `?dev=1`.

### Import format

A JSON list (or `{ "questions": [ ... ] }`) of objects with `section`, `difficulty`
(`Standard`/`Challenge`/`Advanced`), `passage` (text or `null`), `prompt`, `options` (4 strings),
`correctIndex` (0–3), and optional `explanation` and `source`. The Import screen lists the section names
and has a copyable example. Imported options keep the order given.

## Where things live

| Path | What |
| --- | --- |
| `src/config/exams.js` | Tracks, sections, section colors, sprint/custom settings |
| `src/config/geminiModels.js` | The Gemini model list (one place to edit) |
| `src/data/items/` | Built-in hand-written questions (JSON) |
| `src/data/generators.js`, `src/data/bank.js` | Math templates and the bank builder |
| `src/lib/items.js` | Question format, validator, source tags, JSON import parsing |
| `src/lib/ai/` | Gemini client, prompts, strict parsing of Gemini's questions |
| `src/lib/progress.js` | Activity log: daily goal, day streak, recent sessions, per-section answers and time, marbles and the jar's subject log |
| `src/lib/dashboardStats.js`, `src/modes/Dashboard.jsx`, `src/components/charts.jsx` | The progress dashboard: its numbers, its screen, its SVG charts |
| `src/lib/smoothScroll.js`, `src/hooks/useSmoothScroll.js` | Lenis settings, and starting and stopping it on Home, the dashboard and results |
| `src/lib/introGate.js` | Holds back the 3D desk, Motion's features and Lenis until Home's load sequence ends |
| `src/components/hero/` | Home's 3D study desk: the stage, the stills, the scene and its pieces |
| `src/components/jar/`, `src/lib/jar/` | Practice's 3D marble jar: the stage and its key, the scene, the glass and cap models, the physics, sounds and subject colors |
| `src/hooks/` | Settings, Gemini key, question bank, progress, practice and test-session state |
| `src/lib/simulation.js`, `src/hooks/useSimulation.js`, `src/modes/FullTest.jsx` | The full HSPT test: which questions, section times, saving and resuming, its screens |
| `src/lib/adaptive.js`, `src/hooks/useAdaptive.js`, `src/modes/Adaptive.jsx` | Adaptive Star practice: levels, picking the next question, its screens |
| `src/modes/` | Home, practice, 30-question sprint, custom test, full test and adaptive (`ExamMode.jsx`), progress dashboard, import. Custom test, Import, the dashboard and `ExamMode.jsx` load on first use (`LOADERS` in `src/App.jsx`) |
| `src/components/` | Header, drawers (settings, key), question view, test chrome, results, streak flame, motion helpers (`anim.jsx`), dev HUD |
| `src/index.css` | "Bay Glass" color tokens (light and dark), type styles, radii |
| `docs/design-plan.md` | The Bay Glass design plan and build notes |
| `scripts/check-bank.mjs`, `scripts/smoke.mjs`, `scripts/screens.mjs`, `scripts/fps.mjs`, `scripts/contrast.mjs`, `scripts/audit.mjs`, `scripts/desk3d.mjs`, `scripts/jar3d.mjs` | The checks, screenshots, frame rates, contrast, accessibility audit and 3D scene checks above (`scripts/answers.mjs` and `scripts/seedProgress.mjs` are shared by them) |

The Gemini key is stored only in this browser's localStorage and is never committed or logged.

## Gemini models

`src/config/geminiModels.js` lists the models in the order they are tried. They were checked against Google's
Gemini API model and deprecation pages on 2026-12-12: `gemini-3.8-flash`, `gemini-3.6-flash` and
`gemini-3.5-flash-lite`, all stable with no shutdown date. Recheck those pages before adding or changing an ID.
A model saved in the browser that is no longer on the list falls back to the first one.

## Developer HUD

Typing ↑ ↑ ↓ ↓ ← → ← → B A Enter opens a test HUD (force right/wrong, auto-finish a sprint with a set score,
and on the HSPT track a whole full test at the same rate). Force right/wrong also works in the full test and
in adaptive practice, where it moves the level but never saves the answer or the level.
It works in `npm run dev`. In a production build it works only when the URL ends in `?dev=1`. Otherwise the
code does nothing, B and A answer questions as usual, and the HUD's code is never downloaded.

The HUD's "Forced answers count" switch (on by default, saved as `sfprep_dev_count_forced`) makes Force
right / Force wrong count like real answers, for testing: they're saved, right ones add marbles, and an
adaptive session keeps its level. Switched off, a forced answer makes the run "Simulated" instead.
The auto-finished sprints and the simulated full test are always labeled "Simulated" and never add
marbles or activity. Everything is saved in the browser it happens in, so testing on your computer
never touches her progress.

The HUD's **FPS counter** switch puts a small readout at the top of the page that stays after Hide, and
is remembered across reloads (`sfprep_dev_fps`) so a page load can be watched too. It counts the frames
the browser actually produced over the last second (from `requestAnimationFrame` timestamps):
frames per second, the longest gap between two frames, and dropped frames (refresh slots with no new
frame). The refresh rate is the shortest gap it has seen, so it reads 60 Hz on a 60 Hz screen. It
measures the main thread: an animation the compositor runs on its own can be smooth while it shows a
drop. It costs one tiny callback a frame, so turn it off before measuring with `scripts/fps.mjs`.
