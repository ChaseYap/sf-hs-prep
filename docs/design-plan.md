# Bay Glass design plan (Phase 2, step F.1)

Status: **draft for approval**. Nothing below has been built yet.

## Subject, audience, job

- **Subject:** daily practice for the HSPT and Lowell's Star assessment.
- **Audience:** one 8th grader in San Francisco, on a budget Chromebook (1366×768, touch on the tablet layout).
- **Primary job:** make a short daily session feel calm while she works and rewarding when she's done.
- **The one memorable thing:** the marble jar. Every right answer becomes a marble she can see pile up.
  Everything else is quiet so the jar carries the personality.

## Color

The brief's palette, with five shades changed where they failed WCAG AA.

| Role | Light | Dark | Used for |
| --- | --- | --- | --- |
| Fog `--bg` | `#EDF0F6` | `#0A1022` | Page |
| Surface `--surface` | `#FAFBFE` | `#121A33` | Question column, panels |
| Inset `--surface-2` | `#E1E6F1` | `#19234A` | Passages, explanation, inputs |
| Navy ink `--ink` | `#0D1530` | `#E8ECF8` | Text |
| Muted ink `--ink-muted` | `#5A6482` | `#98A3C4` | Secondary text |
| Line `--line` | `#D5DBE8` | `#26315A` | Dividers only |
| **Field edge `--field` (new)** | **`#77829F`** (F.7; was `#7D88A6`) | **`#636E98`** (F.7; was `#5D6994`) | Text-field and select borders |
| Bay ultramarine `--primary` | `#2D45C9` | `#7C8CFF` | Actions, links, focus ring, selected state |
| `--primary-ink` | `#FFFFFF` | `#0A1022` | Text on primary |
| Marigold `--reward` | `#F4B73F` | `#FFC857` | Jar glow, streak flame, celebrations only |
| **Marigold edge `--reward-edge` (new)** | **`#AD780E`** (F.7; was `#B07A0E`) | (same as reward) | Outline on the flame in light mode |
| Success `--success` | **`#1A754D`** (was `#1F8A5B`) | `#4CC38A` | Right answers (always with an icon) |
| Error `--error` | **`#B42C49`** (was `#C2304F`) | `#FF6B88` | Wrong answers (always with an icon) |
| Warning `--warning` | `#B47500` (F.7; was `#B97800`) | `#E0A63A` | Timer ring under 25% left; never text in light mode |

### Contrast results

Checked with a script using the WCAG 2.x formula. Results: before → after the changes above.

- **Light mode, text (4.5:1 needed)**
  - ink, muted ink, primary, and white on primary: all pass on every surface. The lowest is muted ink on inset, at 4.69.
  - success: failed (3.47 on inset, 3.80 on fog). Now `#1A754D`: 4.54 to 5.49.
  - error: failed on inset only (4.38). Now `#B42C49`: 4.94 to 5.97.
  - warning: failed (2.92 to 3.53). It stays `#B97800`, but only for the timer ring and icons, where it passes the 3:1 graphic minimum on fog and surface. In light mode, warning messages use ink text with a warning icon.
- **Light mode, graphics (3:1 needed)**
  - The primary focus ring passes at 6.56 or more.
  - The success and error icons pass.
  - Marigold is 1.57 on fog. The flame gets a `--reward-edge` outline (3.26 on fog, 3.60 on surface). The glow is decoration, so it has no requirement.
  - `--line` is 1.34 against surface. That's fine for dividers but fails WCAG 1.4.11 for empty text fields, which need a visible edge. Hence the new `--field` token (3.41 on surface).
- **Dark mode:** every text pair passes. The lowest is primary on inset, at 5.11. `--field` is added for the same reason (`#5D6994`, 3.20 on surface).
- **F.7 recheck** (`scripts/contrast.mjs`, on the built app): four light-mode graphic colors were 2.82 to 2.98 on the inset color, and so was the dark field edge. In use, that hit the selects on the custom test builder's inset panel (2.82 light, 2.83 dark) and the quant section bars on their inset track (2.98). Each was moved a few shades, keeping its hue, to pass on all three surfaces: see the "F.7" notes in the tables. Placeholder text was 2.95 (Tailwind's half-transparent ink) and now uses muted ink. Full results are under "Build notes (F.7)".

### Section colors

| Section | Brief hex | Light-mode dots and bars | Dark-mode dots, bars, marbles |
| --- | --- | --- | --- |
| Verbal / Star Vocabulary | `#2D45C9` | as briefed (7.23) | **`#5B70E0`**: the briefed hex is 2.30 on dark surface |
| Quantitative / Star Algebra | `#F4B73F` | **`#AD780E`** (F.7; was `#B07A0E`): the briefed hex is 1.74 on surface | as briefed (9.57) |
| Reading / Star Inference | `#1F9E8F` | **`#1A8C7F`**: the briefed hex is 2.90 on fog | as briefed |
| Mathematics / Star Geometry | `#D9486B` | as briefed | as briefed |
| Language | `#8A5CD0` | as briefed | as briefed |

- **Marbles** use the briefed hexes in light mode. Their darker rim gives them an edge on the glass.
- **In the UI,** a section color only ever appears as an 8 px dot or a bar next to its name, and the name is in ink. A section color never fills a chip and never colors text. This also stops Verbal blue (the same hex as `--primary`) from looking like a button.

## Type

The fonts are confirmed on Fontsource (versions checked 2026-12-13). Both are variable, so each family is one file, latin subset only.

- **Bricolage Grotesque** (`@fontsource-variable/bricolage-grotesque` 5.3.2) is for headings and numbers.
  - Axes: weight 200–800, width 75–100, optical size 12–96.
  - Width is part of the design:
    - Big numbers (score, timer, jar count) are **condensed** (wdth 75, wght 720).
    - Screen titles are semi-condensed (wdth 85, wght 680).
    - Small headings stay at full width (wdth 100, wght 620).
  - Weight and width are set per style, never animated.
- **Atkinson Hyperlegible Next** (`@fontsource-variable/atkinson-hyperlegible-next` 5.3.1) is for everything she reads: questions, options, passages, explanations, labels and buttons.
- Numbers use tabular figures where the face has them (to check after install). Nothing uses monospace.

### Scale

This follows Bringhurst's classic scale: 12, 14, 16, 18, 21, 24, 36, 60.

| Style | Face | Size / leading | Notes |
| --- | --- | --- | --- |
| Display | Bricolage wdth 75 wght 720 opsz 96 | 60 / 1.0 | Score, timer; the jar count is 36 |
| Title | Bricolage wdth 85 wght 680 | 36 / 1.1 | One per screen; letter-spacing −0.01em |
| Heading | Bricolage wdth 100 wght 620 | 21 / 1.25 | Report sections, home blocks |
| Question | Atkinson 500 | 21 / 1.45 | The prompt |
| Body | Atkinson 400 | 18 / 1.55 | Options, explanations |
| Passage | Atkinson 400 | 18 / 1.65 | At most 64ch per line, inset panel |
| Small | Atkinson 400–600 | 14 / 1.45 | Meta, legends, labels |
| Tag | Atkinson 600 | 12 / 1.3 | Topic and difficulty tags only |

- All text is left-aligned and in sentence case. There are no all-caps labels.
- Measure is under 75 characters: the practice column is 680 px wide (about 68ch at 18 px).

## Shape, depth and density

Shape encodes role, so radii differ on purpose:

| Radius | Shape | For |
| --- | --- | --- |
| 999 px | Pill | Things you press to *do* something: primary buttons, the track switch, Next |
| 12 px | Soft rectangle | Content she reads or picks: answer options, the question column, passages, track tiles |
| 4 px | Tight | Data: tags, inputs, grid bubbles, key badges, bars |
| 28 px | Large curve | The jar stage, and nowhere else |

- **Depth** comes from tone (fog vs surface vs inset) and 1 px lines. There are no box shadows. The only shadow in the app is the baked oval under the jar, drawn in the SVG.
- **Density** varies by screen:
  - Home is airy (40 px gaps).
  - Practice is spacious, with one question and 16 px between options.
  - Results is a dense report with table-like rows (10 px).
  - Forms (custom test, import, settings) sit in between.

## Layout

Chromebook layout, content up to 1180 px. It is responsive down to 360 px; below 900 px, columns stack.

### Header and navigation (all screens)

```
+------------------------------------------------------------------------+
| SF High School Prep   (HSPT | Lowell Star)          [gear] Settings  [key] |
| Home   Practice   Sprint   Custom test   Import                        |
| ====                                                                   |
+------------------------------------------------------------------------+
```

- Text tabs show the current screen with a 2 px primary underline, not filled dark pills.
- Dark mode and the layout toggle move into a **Settings** drawer, alongside "Reduce animations" and the daily goal.
- The Gemini key drawer stays exactly as it works now (only restyled in F.3).
- "Regenerate with AI" moves to the Import screen as "Ask Gemini for new questions". It is the same action in a new place.

### Home (new screen; the app opens here)

```
+------------------------------------+-----------------------------------+
|                                    |                                   |
|           .-''''''''''-.           | 18 of 30 questions today          |
|          |   o    o     |          | =================--------         |
|          |  o  oo   o o |          |                                   |
|          | oo o  oo o o |          | +-------------+ +---------------+ |
|          |o oo oo o oo o|          | | HSPT        | | Lowell Star   | |
|           '-.________.-'           | | 249 in bank | | 131 in bank   | |
|           (   shadow   )           | | (Practice)  | | (Practice)    | |
|                                    | +-------------+ +---------------+ |
|  143 marbles                       |                                   |
|  o Verbal 41    o Quantitative 30  | [flame] 4 days in a row           |
|  o Reading 22   o Mathematics 35   |                                   |
|  o Language 15                     | Recent                            |
|                                    | Sprint, HSPT        24 of 30  Thu |
|                                    | Practice, Star      12 right   Wed|
+------------------------------------+-----------------------------------+
```

- The jar (left, about 55%) sits on its 28 px stage. It is the only large thing on the screen.
- The goal is a sentence with a thin primary rule, not a ring or a stat tile.
- The two track tiles are the only card-like blocks, because they are choices.
- Recent activity is a plain ruled list.
- On mobile, the jar comes first (up to 60% of the screen height), then the goal, tracks, streak and recent list.

### Practice (one calm column)

```
+------------------------------------------------------------------------+
|           Topic [All HSPT topics v]    Source [All sources v]          |
|           ----------------------------------------------------         |
|           o Mathematics   Challenge             Question 12 of 249     |
|                                                                        |
|           What is 15% of 60?                                           |
|                                                                        |
|           +------------------------------------------------+           |
|           | A  9                                           |           |
|           +------------------------------------------------+           |
|           | B  6                                           |  ...      |
|                                                                        |
|           [check] Correct                                              |
|           15% of 60 = 0.15 x 60 = 9.                                   |
|                                              (Next question)           |
|                                                        +-----+         |
|                                                        | jar |  3 in a row |
+--------------------------------------------------------+-----+---------+
```

- The 680 px column holds one question and nothing else.
- The topic pills become one select, so the filters take a single quiet line.
- Reading questions put the passage in an inset panel above the prompt. The tablet layout keeps the passage beside the question.
- The small jar and the in-a-row streak sit in the bottom-right corner, outside the column.
- Sprints and custom tests use the same column plus the timer ring and the question grid. During a timed test, the corner jar is hidden.

### Results (a report)

```
+------------------------------------------------------------------------+
| Sprint results, HSPT                              (Start another sprint) |
|                                                                        |
| 24 of 30       80% right    12:41 in total    25 s a question   [jar +24] |
| ---------------------------------------------------------------------- |
| By section, weakest first                                              |
| o Reading      =========--------    4 of 6    67%    31 s a question   |
| o Language     ============-----    5 of 6    83%    22 s a question   |
| ---------------------------------------------------------------------- |
| Analyze with AI                                                        |
| ---------------------------------------------------------------------- |
| Review                                        All | Wrong only         |
|  1  [check] Mathematics  What is 15% of 60?       9            12 s    |
|  2  [x]     Reading      Which sentence best...   You chose B; C       |
+------------------------------------------------------------------------+
```

- The score comes first, set in condensed Bricolage.
- Then come the section bars and the review rows.
- The queued marbles pour into the small jar beside the score.
- The review is numbered because the questions are a sequence.

### Settings (drawer, native scroll)

Settings contains: theme (light / dark), layout (Chromebook / tablet), Reduce animations, daily goal, and a link to the Gemini key. It has the same structure as the key drawer.

## Principles

1. **One loud thing.** The jar gets the curve, the glow, the gloss and the only animation that isn't a reply to her. Everything else is flat, toned and still.
2. **Shape tells you what it does.** Pills act, soft rectangles hold content, tight corners hold data.
3. **Color means something or it isn't there.** Primary is an action, green and crimson are right and wrong (always with a check or cross icon and a word), and a section color is a topic dot. Marigold only appears when she has earned something.
4. **Readable first.** Atkinson for everything she reads, passages under 64ch, 18 px body, 44 px targets on the tablet layout, and a visible 2 px focus ring.
5. **Plain words.** Buttons say what happens ("Next question", "Start the sprint"). There are no "→" arrows, no all-caps eyebrows, no middle-dot strings and no monospace. Empty screens tell her what to do next.

## Review against the brief

I sketched the generic answer to "a study app for a teenager". It came out as a white or cream page with an indigo gradient hero, a grid of stat tiles ("5-day streak", "87% accuracy", "1,203 questions") on identical rounded cards with soft shadows, and progress rings. My first draft drifted toward it in places, so I changed these:

| First draft | Why it read as default | Revised to |
| --- | --- | --- |
| The home right column as four equal stat cards (goal, streak, total, accuracy) | The SaaS card kit and the stat-tile grid | The goal is a sentence with a rule, the streak is one line, recent activity is a plain list, and only the two track choices are tiles |
| A huge jar total ("143") with a small "marbles" label | The skill's default hero treatment | The jar is the hero; the count is a 36 px line in the legend |
| A score ring on results | The generic dashboard look | A typographic score plus plain bars |
| Filled dark nav pills and `rounded-lg` on everything (as built now) | One radius regardless of role | Text tabs with an underline, and radius by role |
| Section-colored chip fills | Busy, and Verbal blue reads as a button | A dot plus ink text |
| Uppercase labels, middle dots and monospace numbers (as built now) | Template chrome | Sentence-case labels, real layout, tabular figures |

Also removed, in the spirit of taking one accessory off:

- The colored left-border stripe on review rows. The check or cross icon column says it already.
- A date line above the daily goal. "Today" already says it.

The plan also avoids the other common looks: no cream, no black-and-acid, no broadsheet rules, no gradient washes and no decorative blobs.

## Libraries (checked on npm 2026-12-13)

| Package | Version | Used for | Loaded |
| --- | --- | --- | --- |
| `motion` | 15.0.2 | Feedback, layout transitions (`motion/react`) | `m` + LazyMotion in main; features lazy (F.5) |
| `lenis` | 1.3.30 | Smooth scroll on home, dashboard and results | Lazy, after Home's load sequence (F.6) |
| `matter-js` | 0.20.0 | Jar physics | Lazy |
| `canvas-confetti` | 1.9.4 | Results at 80% or higher | Lazy |
| `lucide-react` | 1.91.0 | Icons (check, cross, flame, gear, key, timer) | Tree-shaken |
| Two font packages above | 5.3.x | Type | Self-hosted |

- I don't have the Motion AI Kit skill here. For Motion API details in F.5 I'll read the current docs at motion.dev rather than rely on memory.
- **Bundle before this pass:** JS 386.53 kB (118.38 kB gzipped), CSS 25.56 kB (5.61 kB gzipped).

## Open decisions (my recommendation first)

1. **Home needs data the app doesn't keep yet.** "Today's goal", a day streak and recent activity need a small activity log in localStorage. The original step 8 dashboard would use the same log. Today, stats only live in memory.
   - *Recommend:* add that log with F.2, with a default goal of 30 questions a day (one sprint's worth), editable in Settings.
   - *Alternative:* show only what exists now (this visit's answer streak, bank sizes), which leaves the goal and recent list empty.
2. **Reduce animations on her Chromebook.** The brief turns it on when the device has 4 or fewer CPU cores or 4 GB or less memory. Most budget Chromebooks report 2–4 cores, so she would likely get the static jar instead of the physics one by default.
   - *Recommend:* keep the toggle and the OS setting, but default it on only for 2 or fewer cores or 4 GB or less memory. Then decide from the 6× throttle numbers in F.7.
   - *Alternative:* keep the brief's rule as written.
3. **Quantitative's marbles are the reward color.** Quant and Star Algebra use `#F4B73F`, the same marigold as `--reward`, so about a fifth of all marbles will be marigold.
   - *Recommend:* keep it, since the marbles are the reward, and use the darker `#B07A0E` for Quant dots and bars in light mode (as above).
   - *Alternative:* move Quant to a tangerine so marigold stays rare.
4. **How this merges with the original order.** These screens don't exist yet: the dashboard, the full HSPT simulation (original steps 8–9) and the Settings screen. The model-ID check and the `?dev=1` gate for the HUD (original step 5) haven't been done either.
   - *Recommend:* F.2 next. Do original step 5 before F.3, because F.3 restyles the key drawer and the HUD. Restyle what exists in F.3. Build the dashboard and simulation afterwards, directly in this style.

All four were approved as recommended.

## Build notes (F.2)

What changed from the plan while building, and why:

- **Bricolage loads weight and width only.** The `opsz` axis was dropped (`wdth.css` instead of `standard.css`). That saves about 53 kB of font, and the display sizes still read well. Atkinson loads its weight axis.
- **"Regenerate with AI" moved to the Import screen** as "Ask Gemini for new questions". The header now holds only the track switch, Settings and the key. Dark mode and layout moved into Settings.
- **Practice topics are a select, not a row of pills.** One quiet line (Topic, Source) keeps the column calm. Each topic shows its question count.
- **This visit's run** ("N in a row", "N of M right, best run N") moved from the old mode bar to the small corner jar on the practice screen.
- **The progress log** (`sfprep_progress_v1`) records practice answers, finished sprints and custom tests. Simulated runs from the dev HUD are never recorded, and the smoke test checks that.
- **Bundle after F.2 (before step 5 and F.3):** JS 410.06 kB (126.23 kB gzipped), which is +23.5 kB (+7.9 kB gzipped) for Home, the drawers, icons and the progress log. CSS 31.7 kB (6.9 kB gzipped). Fonts are separate files, loaded only for the character sets on the page: 79 kB for Bricolage latin and 34 kB for Atkinson latin.

## Build notes (F.3)

Every screen now uses the Bay Glass look. F.3 covered results, the sprint, the custom test, Import, the key drawer and the dev HUD. Settings was done in F.2, and the dashboard doesn't exist yet: it gets built later, directly in this style.

- **Results** follow the wireframe:
  - The title, with the next action on the right.
  - The score in condensed Bricolage, with score, time and pace as plain labeled text (no tiles).
  - Section rows, weakest first, with bars in their section colors.
  - Coach notes (the Analyze with AI button).
  - A numbered review with an "All / Wrong only" switch. Each row says Right, Wrong or Not answered next to an icon.
  - The "jar +N" pour beside the score is for F.4.
- **Tests** use the practice column:
  - The top bar has "Question N of M", how many are answered, time on this question, the timer ring and Submit test.
  - The ring is ink, then warning under 25%, then error under 10% (or the old 1:30 mark, which is 10% of a sprint anyway). The digits beside it carry the same information. The ring only moves once a second; any smoothing is for F.5.
  - The question grid: unanswered bubbles are outlined and answered ones filled. With instant feedback, a check or cross sits beside the number, not only green or red.
- **The custom test builder** keeps tiles only for the two-way source choice. Topics are plain checkbox rows with a section dot; five ticked tiles read as a wall of blue.
- **The key drawer** now uses the shared Drawer: focus trap, Escape, focus returned to the opener. What it does is unchanged (save and test, remove, model choice, show/hide).
- **The dev HUD** sits bottom-left, so it never covers the practice corner jar.
- **Tablet layout:** every button, text field and select is at least 44 px tall. The smoke test now measures this.
- **Fixed:** class clashes such as `w-full` with `w-auto` and two backgrounds on one button. Inputs now have a width-free base style.
- **Bundle after F.3:** JS 413.06 kB (127.51 kB gzipped) and CSS 31.2 kB (6.9 kB gzipped). The HUD is a separate 2.6 kB file that only loads with `?dev=1` or in dev builds.

### Deviations so far (for the F.7 list)

- The JSON box and example on the Import screen, and the field names in its format notes, stay monospace. They are code she types, not data labels.
- Multiplication dots in math questions stay, because they are math notation, not middle-dot meta strings.
- Bricolage loads without the optical-size axis (F.2), to save about 53 kB.
- The reduce-animations default threshold is still to be decided from the F.7 numbers.

## Build notes (F.4)

The jar is now a Matter.js simulation (matter-js 0.20.0, checked on npm: MIT, published by its author from the official repository).

- **Layers:** SVG glass behind (glow, baked shadow, glass tint), then the canvas of marbles, then SVG glass in front (base, edge, lip, highlight stripe). The canvas is clipped to the jar outline.
- **Marbles:** one glossy sprite per color is drawn once on an offscreen canvas, then stamped with `drawImage`. Sprites are redrawn when the theme or size changes. Sizes vary by about 10%. No blur, glow, shadow or CSS filter per frame. Only the fading oldest marbles use canvas opacity.
- **Loading:** the still SVG jar shows first. Matter-js loads when the browser is idle. The marbles are pre-stepped off screen (150 steps, 10 a frame) and the canvas then fades in over the still jar. With the OS reduced-motion setting, only the still jar is shown, and matter-js is never downloaded. F.6 adds the in-app toggle.
- **Running cost:** the loop runs only while something moves. It stops after half a second of stillness, or 9 s after the last drop or shake. It pauses off screen and in hidden tabs. During timed tests no jar is mounted, so nothing runs.
- **Live drops:** in practice, and in untimed custom tests that show answers right away. A right answer raises the saved count, and the jar drops the new marble through the neck. The custom test's corner jar says "Marbles are saved when you finish", because test marbles were already saved only on finishing.
- **Pour on results:** timed sprints and tests, and tests graded at the end, pour their marbles into the results jar after about half a second. The text beside the jar says "N marbles added to your jar". A pour happens once per test: coming back to the same results shows the jar settled.
- **Cap:** at most 80 marbles are drawn. Past that, the oldest fade out over 0.6 s while the total keeps counting. The optional "start a new jar and keep trophies" was not built.
- **Shake:** a button over each jar ("Shake the marble jar (N marbles)") gives every marble a small hop. It also tilts the jar by a few degrees with a Web Animations transform; F.5 can move this to Motion.
- **Dev HUD:** forced practice answers already skipped saving. Now a sprint or custom test with a HUD-forced answer becomes a simulated run: labeled, not saved, no marbles. Simulated results have no jar.
- **Tests:** the smoke test checks the physics jar loads, the live drop for right (and not wrong) answers, the sprint pour equal to the score, no second pour, live drops in an untimed instant test with no pour after, no drops from the HUD, pixels drawn in dark mode, and reduced motion without matter-js.
- **Bundle after F.4:** main JS 420.1 kB (129.8 kB gzipped), up 7 kB from F.3. CSS is 33.0 kB (7.2 kB gzipped). The jar physics file is separate and lazy: 87.8 kB (28.1 kB gzipped).
- **6x CPU throttling, 80-marble jar:** the physics jar is ready about 0.9 s after Home appears. It adds two long tasks of about 55 to 60 ms. A shake adds none.

### More deviations (for the F.7 list)

- Timed custom tests with answers shown right away pour on results, not live, because nothing decorative runs during timed tests.

## Build notes (F.5)

Motion 15.0.2 (`motion/react`) and canvas-confetti 1.9.4, both checked on npm. Motion is MIT, published by Motion Division. canvas-confetti is ISC, published by its author.

- **Loading:** the app uses Motion's small `m` components inside `<LazyMotion strict>`. Motion's animation, gesture and layout code (`domMax`) is a separate 37.9 kB gzipped file, fetched when the browser is idle after the first screen. Until it arrives, `m` components render their end state. Entrances that start hidden check `motionReady()` first, so nothing can get stuck invisible. canvas-confetti loads only when a results screen earns it. It draws in a worker (OffscreenCanvas).
- **Answering:** her pick presses in with a spring (scale 0.97 back to 1, about 150 ms).
  - Right: the check beside "Correct" draws in (stroke), and the right option turns green with the icon and word. One marble drops into the corner jar, as in F.4.
  - Wrong: the picked option shakes sideways (250 ms) with its cross and "Your answer". The right option's check draws in after the shake.
  - Colors change over 150 ms in both cases.
- **Explanation:** it slides open under the question. The question panel's size change is a Motion layout animation (scale with counter-scaled children, clipped by `overflow: clip`), not a height animation. The explanation fades in and moves down 8 px.
- **Next question:** the panel animates to the new question's size, and the new content glides in from 18 px to the right while fading in (240 ms).
  - Timed sprints and timed custom tests are "calm": no layout animation, only a 120 ms fade on the new question.
  - The panel measures its layout only when the question or its answered state changes, so the once-a-second test clock costs nothing.
- **Timer ring:** it glides between the once-a-second ticks with a 1 s linear `stroke-dashoffset` transition. Its color changes over 200 ms: ink, then warning under 25%, then error under 10%.
- **Streak flame (practice corner):** each right answer in a row pops the flame and leaves it slightly larger, up to 10 in a row. At 5, 10 and 25 it pops further, throws one ring of marigold sparks (transform and opacity, 500 ms, once) and announces "N in a row. Nice run." to screen readers. The pop uses Web Animations on the compositor.
- **Results:**
  - The score counts up over 0.6 s. Screen readers get the final number only.
  - The section bars then fill one after another (`scaleX`, 0.3 s each, 0.1 s apart).
  - A real run at 80% or better gets one small burst of 60 confetti pieces in the marble colors, right after the count. Simulated runs and anything under 80% get none.
  - Coming back to the same results shows them finished: no count-up, no bars filling, no second burst (the same rule as the jar's pour).
- **Buttons:** a `.press` class scales buttons, segmented switches, header buttons, the drawer close, the question grid and the Home track cards to 0.97 while pressed. It is CSS (`scale`), so it needs no JavaScript. Nothing idles or loops.
- **Reduced motion (OS setting now; the in-app toggle comes in F.6):**
  - `<MotionConfig skipAnimations>` makes every Motion animation jump to its end. The panel's layout animation is turned off too, because skipAnimations doesn't cover it (a screenshot caught the explanation clipped for 240 ms).
  - The ring steps once a second.
  - The count-up, flame pop, sparks and confetti don't run.
  - What's left is the brief color change on the options.
- **Tests:**
  - New smoke checks:
    - The ring glides, but not with reduced motion.
    - With reduced motion, the explanation opens at once and nothing in the panel is transformed.
    - No confetti file loads for runs under 80% or simulated runs.
    - A real 26 of 30 counts up and fires one burst.
  - For that check, the test browser learns every practice answer, then takes a sprint for real. `scripts/screens.mjs … f5` shows each animation mid-way: check drawing, shake, explanation opening, next question gliding, streak sparks, count-up, bars filling, confetti, and the same states with reduced motion.
- **Measured at 6x CPU throttling (Event Timing, input to next paint, practice):**
  - Answering takes 32 to 48 ms after the first answer, and moving on takes 24 to 40 ms.
  - With reduced motion it's about the same (20 to 32 ms), so the animations cost little.
  - The very first answer takes 130 to 140 ms, with one 80 ms long task (first-time code). F.7 will look at it.
- **Bundle after F.5:**
  - Main JS: 462.5 kB (145.3 kB gzipped), +15.4 kB gzipped over F.4, for the `m` components, MotionConfig and LazyMotion.
  - Lazy files: Motion features 108.4 kB (37.9 kB gzipped), confetti 10.6 kB (4.2 kB gzipped).
  - CSS: 33.8 kB (7.4 kB gzipped).
  - Importing the full `motion` component would have put 173.1 kB gzipped in the main bundle, so I used LazyMotion.

### F.5 deviations (for the F.7 list)

- The check mark and the timer ring animate an SVG stroke (`pathLength` / `stroke-dashoffset`), not only transform and opacity. A drawn check and a smooth ring both need it. Both are tiny (18 to 34 px) and cause no layout, only paint.
- Colors change over 150 to 200 ms (options, ring, timer digits), also with reduced motion. That is the brief's "brief color change".
- The streak celebration and the results sequence run longer than the 250 ms feedback limit (sparks 500 ms; count-up then bars about 1.3 s in all). Each step stays within the limits, and the results sequence plays only once per run.
- The panel's 1 px border scales slightly during its 240 ms layout animation. Motion corrects the corner radius but not border width.
- On the tablet layout, moving between a passage question and a plain one changes the panel's width as well as its height. For those 240 ms, the new content shows through the growing panel like a short wipe. Screenshot sets now wait 1.6 s before a static shot, so they show the settled screen.

## Build notes (F.6)

Lenis 1.3.30, checked on npm (MIT, published by darkroom.engineering from its official repository).

- **Home's load sequence** plays once per visit, the first time Home shows, and is plain CSS (`.intro-*`):
  - 0 to 320 ms: the jar rises 10 px and grows from 95% while it fades in.
  - 120 to 500 ms: the still marbles drop 22 px into place with a small bounce.
  - 240 to 700 ms: the jar caption, today's goal, the two tracks, the streak and the recent list rise 12 px and fade in, 45 ms apart.
  - Coming back to Home in the same visit shows it at once. Nothing else on any screen reveals on scroll, and cards have no hover animation.
- **Nothing else starts while it plays.** A small gate (`src/lib/introGate.js`) opens when the sequence's animations finish, or after 3 s at the latest. Motion's features, the physics jar and Lenis wait for it and then for idle time.
  - The physics jar then adds and settles its marbles in slices of at most 6 ms of idle time, instead of 10 engine steps a frame. At 6x, a slice of 10 steps took about 40 ms, a dropped frame each time.
  - The canvas still fades in over the still jar, as in F.4.
  - Because a fill now waits between slices, it checks after every wait whether the jar was destroyed or refilled meanwhile, and stops if so. Before that check, switching theme during a fill at 6x could step a cleared engine. The page threw "Cannot read properties of undefined (reading 'x')", and the smoke test caught it.
- **Fonts arrive before the first frame.** Both latin font files are preloaded from `index.html`. The app waits for them before its first render, for 400 ms at most. They arrive in 15 to 20 ms here, and in about 120 ms at 6x. Without this, the fonts swapped in just after the first frame, and the whole page laid out again in the middle of the sequence.
- **Lenis** runs on Home and results only, with duration 1.1, smooth wheel only, no anchors, no snapping and no touch smoothing.
  - It starts in idle time after the load sequence, from its own lazy file, and is destroyed when she leaves.
  - Practice, tests, passages, Import and both drawers scroll natively. Drawers have `data-lenis-prevent`, and anything inside a `role="dialog"` is skipped.
  - Ctrl + wheel zoom, keyboard scrolling (arrows, Page Up/Down, Home/End, space) and find in page work as before. The smoke test checks End, a 400 px wheel turn and that Lenis is gone in practice.
- **Reduce animations** is a switch in Settings, in a new Animations group:
  - Left alone, it follows the device. It turns on when the OS asks for reduced motion, or when the device reports 2 or fewer processor cores or 4 GB or less of memory. The line under it says which, for example "On, because this device has 2 processor cores."
  - Once she flips it, her choice is saved and wins over the device, in both directions. "Use the device setting" goes back to following the device.
  - When on: no load sequence, no smooth scrolling, a still jar (matter-js is never downloaded), and Motion animations jump to their end. The ring steps once a second. Only brief color changes remain.
- **Frame rates:** a new script, `scripts/fps.mjs`, replays Chrome's per-frame record against a 60 Hz screen at 1x and 6x CPU throttling, using a long-time user's full jar (400 marbles). Two runs of the final build:

| Animation | 1x fps | 6x fps | 6x response |
| --- | --- | --- | --- |
| Home load sequence | 60.0, 60.0 | 60.0, 60.0 | 71 to 82 ms after the page starts |
| Physics jar takes over | 50.0, 51.4 (1 frame), then 60.0 | 60.0, 60.0 | — |
| Jar shake | 60.0 | 60.0 | 21 to 22 ms |
| Home wheel scroll (Lenis) | 60.0 | 60.0 | 0 ms |
| Settings drawer opens / closes (no animation) | — | — | 53 to 57 / 11 to 14 ms |
| Answer right (check, explanation, marble drops) | 60.0 | 60.0 | 36 to 49 ms |
| Answer wrong (shake, explanation) | 60.0 | 60.0 | 27 to 29 ms |
| Next question glides in | 60.0 | 60.0 | 18 to 21 ms |
| Streak of 5 (flame pop, sparks) | 60.0 | 60.0 | 36 to 39 ms |
| Sprint timer ring | 60.0 | 60.0 | — |
| Sprint answer and next | 60.0 | 60.0 | 19 to 22 ms |
| Results 26/30 (count-up, bars, confetti, pour) | 60.0 | 59.7, 60.0 | 133 to 153 ms; 107 to 120 ms with the review-row change below |
| Results wheel scroll (Lenis) | 60.0 | 60.0 | 0 ms |

  - Before these changes, at 6x: the load sequence ran at 46.7 fps, the jar takeover at 55.6 and the results at 56.4 (13 dropped frames). An open drawer took 40 fps and answering right 57.5.
  - The single frame in the jar takeover at 1x has nothing behind it on the page's main thread. The only other work at that moment was the GPU process's vsync timer. It's the headless browser's frame timing, and it never shows at 6x, where the page is six times slower.
  - The results frame at 6x is real. It falls right after the results screen first draws, when style, layout and paint of the whole page took about 28 ms at 6x.
    - Review rows now use `content-visibility: auto`, so rows below the fold are laid out and painted only as they near the screen. That halved the paint and brought the screen's first frame at 6x from about 145 ms to 108 to 120 ms.
    - One frame still drops at 6x in some runs (style and layout about 7 ms, paint about 5 ms). The rest is on the F.7 list.
    - Find in page and screen readers still reach every row.
- **Smoke test** (1x and 6x, all passing, no console errors). New checks:
  - The load sequence plays on the first Home and not on coming back.
  - Lenis is on Home and results and gone in practice; a wheel turn glides and settles about 400 px down; End still scrolls; the drawer scrolls natively.
  - The switch follows the device until she chooses; switching applies at once and is saved; Lenis is off when reduced; "Use the device setting" goes back.
  - With the OS setting: no sequence, Lenis never downloaded, the switch says why, and her "off" wins (the ring glides again).
  - A 2-core device: reduced, no sequence, and neither the physics jar nor Lenis downloaded.
- **Timings at 6x (smoke test):** Home visible at 575 ms (F.5: 733 ms). The physics jar is ready about 2.3 s after that (F.5: 0.3 s), because it now waits for the sequence and settles in idle slices. The still jar shows meanwhile and looks the same.
- **Bundle after F.6:**
  - Main JS 465.8 kB (146.5 kB gzipped), +3.3 kB (+1.2 kB gzipped) over F.5 for the switch, the gate and the font wait.
  - Lenis is a separate 22.3 kB file (6.3 kB gzipped), plus 0.45 kB of CSS, loaded only on Home and results with animations on.
  - CSS 35.2 kB (7.8 kB gzipped), +1.4 kB over F.5 for the switch, the load sequence and the review rows.

### F.6 deviations (for the F.7 list)

- **Low-end default:** reduced on 2 or fewer cores or 4 GB or less of memory, as approved in F.1 open decision 2, rather than the brief's 4 cores. The F.7 numbers will settle it.
- **Loading is held back during the sequence:** the physics jar, Motion's features and Lenis wait for Home's load sequence. At 6x, the physics jar takes over about 2 s later than in F.5.
- **The first render waits for the fonts**, for 400 ms at most.
- **The settings and key drawers open and close at once.** They have no slide, so they don't count as motion. That has been so since F.3.
- **One Home section is not on the compositor.** In Chrome, one `<section>`'s rise runs on the main thread ("incompatible animations"). It still holds 60 fps at 6x, because nothing else runs then.
- **Results at 6x** could drop one frame as the screen first draws (above). Fixed in F.7.
- **Headless measurement:** `fps.mjs` makes one throwaway traced load first. The first traced page in a newly started browser pays about 64 ms in the GPU process for starting tracing, with or without any app animation. CPU throttling slows the page's main thread only, not the GPU or compositor.

## Build notes (F.7)

Everything was run under 6x CPU throttling in Playwright (Edge), plus 1x for comparison and 10x for headroom.

### Dropped frames found and fixed

- **Results, one frame at 6x as the screen first draws (2 of 3 runs).** The frame-rate script's new detail mode (`FPS_DIAG=2`) lists the main thread's timeline and V8's JS samples around a dropped frame. It showed that the frame after the first was a *second* React render.
  - The test is saved to progress in an effect after the results first render, and the jar only appeared once the save landed. So the results jar (still SVG, about 80 marbles) was built one frame late: a 15 ms task, then a style recalculation of 214 elements, while the count-up had started.
  - Fixes:
    - The results jar now renders in the first frame, showing saved marbles plus this test's. That is the same total the save then makes, so nothing is rebuilt.
    - The 30-row review list is memoized, so the save's re-render skips it.
    - The save runs in a layout effect, so its re-render folds into the first frame instead of the next one.
  - Result: 8 of 8 runs at 60.0 fps at 6x, with the screen first drawn in 112 to 141 ms.
  - Saving itself is unchanged: same data, same once-per-test rule, never for simulated runs.
- **Physics jar setup under a slow CPU.**
  - The jar settles its marbles in idle time. Idle callbacks come about once per idle period (~50 ms), and each slice was capped at 6 ms, so the jar used about a tenth of the spare time.
  - Now, when the browser reports a long idle period (no frame due for 40 ms or more), a slice may take up to 20 ms. Between frames the cap stays at 6 ms.
  - Cold page, physics ready after load:

    | CPU | Before | After |
    | --- | --- | --- |
    | 1x | 0.8 to 1.3 s | 1.1 s |
    | 2x | — | 1.7 s |
    | 4x | — | 5.0 s |
    | 6x | 21 to 27 s | 15 s |

  - The 6x figure is mostly the emulator: under CDP CPU throttling, idle callbacks on an idle page wait about 300 ms each (63 ms at 1x), because the throttler stretches idle periods. Real hardware doesn't do that.
  - The still jar shows meanwhile and looks the same. Only the shake and live drops wait.
- **No other drops.** Two new scenarios run at 60.0 fps at 6x: an untimed custom test with instant feedback (answer, live drop, next, results without a second pour), and dark practice on the tablet layout. The only non-composited animations anywhere are the 150 to 200 ms color changes on answer options and the ring's stroke (see the F.5 deviations).

### Final frame rates (`screenshots/fps-report.txt`, `fps-report-10x.txt`)

22 measured animations and interactions, with a long-time user's full jar:

| | 1x | 6x | 10x (headroom) |
| --- | --- | --- | --- |
| Frame rate | 60.0 for every one, 0 dropped | 60.0 for every one, 0 dropped | 60.0, except results 59.4 (2 frames) and custom answer 58.7 (1 frame) |
| Response (input to first new frame) | 1 to 12 ms | 15 to 36 ms for answers and moving on; 53 ms drawer; 106 to 110 ms to the results screen | 31 to 89 ms; about 205 ms to results |

- At 6x, the only long frame is Home's very first render (118 ms), before the load sequence starts moving.
- Smoke test: 203 checks pass at 1x and 6x, with no console errors. At 6x, Home shows at 571 ms and a first answer gets feedback in 100 ms.

### Bundle

| File | Size | Gzipped | Loaded |
| --- | --- | --- | --- |
| Main JS | 466.0 kB | 146.6 kB | At start |
| CSS | 35.3 kB | 7.8 kB | At start |
| Motion features | 108.4 kB | 37.9 kB | Idle, after the first screen |
| Jar physics (matter-js) | 88.2 kB | 28.2 kB | Idle, only with animations on |
| Lenis | 22.3 kB + 0.45 kB CSS | 6.3 kB | Home and results, only with animations on |
| canvas-confetti | 10.6 kB | 4.2 kB | Results at 80% or better |
| Dev HUD | 2.6 kB | 1.0 kB | Dev builds or `?dev=1` |
| Fonts (latin) | Bricolage 78.8 kB, Atkinson 34.0 kB | (woff2) | Preloaded |

- Before Phase 2, the app was JS 386.5 kB (118.4 kB gzipped) and CSS 25.6 kB (5.6 kB gzipped).
- The main bundle grew 28.2 kB gzipped across Phase 2. Most of that is Motion's `m` components and LazyMotion (15.3 kB, F.5). The rest is Home, the drawers, the activity log and the icons (F.2–F.4), and the animation switch (F.6).
- F.7 added 0.1 kB.

### Contrast (`scripts/contrast.mjs`)

Both themes. Token pairs, then every visible piece of text and every field edge on each screen, against the color actually behind it:
- Screens: Home, Settings, the key drawer, practice (unanswered, right, wrong), the custom test builder, Import, a running sprint, the whole results page with all 30 rows, and the tablet layout with a passage.
- Thresholds: text 4.5:1, large text 3:1, field and switch edges 3:1.

| | Light | Dark |
| --- | --- | --- |
| Text token pairs (4.5:1) | 31 pass; lowest success on inset, 4.54 | 37 pass; lowest primary on primary tint, 4.67 |
| Graphic token pairs (3:1) | 33 pass; lowest warning on inset, 3.06 | 33 pass; lowest field on inset, 3.05 |
| Text and edges on screens | every check passes; lowest text 4.54 ("Correct"), lowest edge 3.07 | every check passes; lowest text 5.77, lowest edge 3.05 |

- **Fixed on the way:**
  - Placeholder text was 2.95:1 (Tailwind's half-transparent ink) in the key field and the Import box. It now uses muted ink (5.67 on surface).
  - The custom test builder's selects sit on an inset panel, where the field edge was 2.82 (light) and 2.83 (dark). `--field` moved to `#77829F` light and `#636E98` dark.
  - The quant section bar sits on an inset track, where it was 2.98. `--sec-quant` and `--reward-edge` moved to `#AD780E`, and `--warning` to `#B47500`, for the same 3:1 on inset.
- **Exempt (WCAG 1.4.3):** disabled controls such as "Previous" on question 1 and "Check questions" with an empty box. They're listed in the report but not judged.

### Reduce animations default

The rule stays as approved: reduced by default with 2 or fewer cores, or 4 GB or less of memory.
- Every animation holds 60 fps at 6x and, apart from a frame or two, at 10x.
- The brief's "4 cores or fewer" would turn motion off on most budget Chromebooks for nothing.
- On a 2-core machine, the page shares both cores with the compositor and raster threads, which CPU throttling can't model.
- An 8 GB Chromebook reports 8 GB (Chrome caps the value at 8), so memory alone won't reduce hers.
- She can always flip the switch.

## Build notes (original step 8: progress dashboard)

Built directly in the Bay Glass style, after Phase 2. Screenshots: `node scripts/screens.mjs s8 f8`.

**What it shows.** The Progress tab, for the track chosen in the header:
- Totals: questions answered, percent right, average pace, and study time (both tracks).
- "Work on next": the two weakest sections with 10 or more answers, each with a "Practice this topic" button that opens practice filtered to it. The brief's "weakest topics" are sections, because questions carry no finer topic.
- Score history per mode: sprints, custom tests or practice days. It's one line of the latest 20 scores, 0–100%, with the newest value labeled.
- Accuracy and pace per section over time: 8 weekly buckets as a trend line per section, beside the all-time number.
- Total practice time: minutes per day for the last 14 days as columns, with the busiest day labeled.

**Data.** Progress could only count answers per day, so it gained per-section answers, right answers and seconds per day, and seconds per session. Old saves still load, and their days count in totals only.
- Practice time runs from the question appearing to her answer. It's capped at 3 minutes and restarts when the tab comes back into view.
- Tests use their own per-question clock (`timeSpent`).
- Session history grew from 40 to 200 rows, enough for months of scores.
- HUD runs were never saved, so they can't reach the dashboard. The smoke test checks this.

**Charts** (`src/components/charts.jsx`): plain SVG, no chart library, so the whole dashboard is one 5.6 kB gzipped chunk. Marks follow the chart rules:
- 2 px lines and 8 px dots with a 2 px surface ring.
- Columns at most 24 px wide, with 4 px rounded tops.
- Hairline gridlines; labels in ink and muted ink, never the series color.
- One series per chart, so no legends; section rows carry their name beside the line.
- Hover snaps a crosshair and readout to the nearest point. With the chart focused, the arrow keys do the same and a live region reads it out. Every chart has a "Show as a table" view.
- Pace trend lines use each section's own range, because a 0–60 s scale made a few seconds' change look flat. They have no zero baseline, and the caption says so.

**Motion.** On opening, the five blocks rise in turn (240 ms each, 40 ms apart), chart lines fade in, and the study-time columns grow from the baseline. All of it is done by 400 ms, uses transform and opacity, and is off with reduced animations. Lenis runs here too, through `useSmoothScroll`.

**Opening fast.**
- React 19 holds a Suspense boundary's first reveal for about 300 ms. The first visit took 308 ms, though the chunk loads in 3 ms. A transition didn't help.
- App now loads the chunk first and then switches screens, so the dashboard renders straight away. A newer tab choice cancels a pending switch.
- The chunk is also fetched when the pointer rests on the tab, a finger touches it, or it gets keyboard focus.
- Result: 39 ms to the heading at 1x, 120 ms at 6x, in the smoke test.

**Dev HUD FPS counter.** A switch in the HUD shows a small readout at the top of the page. It stays after Hide and is remembered across reloads.
- It counts `requestAnimationFrame` timestamps over the last second: fps, the longest frame gap, and dropped refresh slots.
- The refresh period is the shortest gap it has seen, so it reads 60 Hz on her screen. Headless Edge runs at 250 Hz, so the test screenshots read about 240 fps.
- It measures the main thread, and it adds one tiny callback a frame, so it's off unless switched on.
- The font is left stock (system monospace), as asked.

**Measured on the final build.**
- Frame rates (`screenshots/fps-report.txt`): all 27 windows run at 60.0 fps with no drops at 6x, including the 5 new dashboard ones. At 6x the dashboard opens in 137 ms (results take 118 ms); switching views takes 20–28 ms.
- At 1x, the chart readout dropped one frame in 1 of 3 reruns, with no page work behind it (the headless GPU process's vsync thread). Everything else is 60.0.
- Smoke test: 233 checks pass at 1x and 6x (30 new). They cover practice time per answer, the dashboard's counts matching saved data, the sprint table listing only real runs, the keyboard readout, Lenis, the pace view, the track switch, "See all progress" and the FPS counter.
- Contrast: the dashboard (accuracy with every table open, pace, and almost no data) passes in both themes. The lowest text is 4.69:1 light and 6.06:1 dark.
- Bundle: main JS 468.9 kB (147.6 kB gzipped, +1.0 kB), CSS 37.6 kB (8.1 kB gzipped, +0.4 kB). The dashboard chunk is 15.7 kB (5.6 kB gzipped). The dev HUD is 4.2 kB (1.7 kB gzipped) with the counter.

**Test notes.**
- Playwright's full-page capture leaves out an SVG chart whose fade ran on screen, though a real resize draws it fine. `screens.mjs` now grows the window to the page height instead.
- The smoke test's tablet passage check now waits for the layout to settle. It used to start on the practice screen; now it arrives from the dashboard, so the screen mounts fresh and is still animating at 6x.

## Build notes (original step 9: full HSPT test and adaptive Star)

**Where it lives.** One new tab, named for the track: "Full test" on HSPT, "Adaptive" on Lowell Star. Both screens are one lazy chunk (`ExamMode.jsx`), loaded the same fast way as the dashboard. The state hooks stay in the main bundle, so a running test survives a tab switch.

**Full HSPT test.**
- Section order, counts and times are from brief section 11 and live in `src/config/exams.js`.
- **Flag: the Language time limit is not confirmed.** It is a setting on the set-up screen, clamped to 10–60 minutes. The default is 25, which makes the whole test about 2.5 hours, matching the brief's total. The screen says the official time isn't confirmed.
- No question repeats in a test. Questions are matched by content, so an imported copy of a built-in question doesn't count twice. Reading passages stay together.
- **Thin bank.** Reading has 7 of 62 questions and Language 14 of 60, so the full test can't be full yet. Those sections run short with their time cut in proportion (Reading 3 min, Language 6 min), so the pace stays real. The set-up screen lists what's missing and links to Import. Verbal, Quantitative and Mathematics are full.
- Moving is limited to the running section, as on paper. Finishing with blanks asks first, with a button to jump to the first blank. In the last 60 seconds, if any are blank, a notice says a wrong answer costs nothing, as the brief asks.
- A break screen sits between sections and shows no score, so one bad section doesn't color the next. She can end the test there and have the sections taken graded.
- **Saved as she goes.** The questions are saved once. Her answers and place are saved on every change, and the clock every 5 seconds and when the page is hidden or closed. A reload, a closed tab or a crash resumes where she was, with the clock where it stopped. The clock runs only while the test screen shows; the brief doesn't say, and a test left open shouldn't run out in the background.
- Results show raw scores by section and the time used. The HSPT's scaled scores and percentiles depend on a norm group the app can't know, and the results say so. With more than 60 questions, the review starts on wrong answers.
- A finished test is saved as kind "full" with its own line on the dashboard (HSPT only). The AI coach has a full-test prompt with section times.

**Adaptive Star practice.**
- The brief's rule: harder after a right answer, easier after a miss, with a running level indicator, and no invented counts or times. So it is untimed, open-ended, and never claims to be a Star score.
- Levels 1–3 are the bank's difficulty tags (Standard, Challenge, Advanced). Each answer moves one level, clamped. Starting at 2 lets her go either way at once.
- The next question is unseen in this session, at her level if possible. Otherwise the nearest level fills in, leaning the way she is heading, and the screen says so. It alternates the two sections of the subject when it can.
- **Thin bank.** Star Reading has 18 questions (1 / 10 / 7 by level), so a session runs out fast; the set-up card warns under 30. Star Math has 112.
- The level indicator is three rising bars and "Level 2 of 3", read out to screen readers. It doesn't rely on color: the bars fill and the words say the level. A small step line shows the session, with filled dots for right answers and hollow dots for misses.
- Each subject remembers the level she ended on. Her answers count as Star practice (marbles, goal, dashboard), and the summary has a table view of the path.

**HUD.** Force right/wrong works in both modes, and "Full HSPT test at the same rate" fills a whole simulated test. Simulated runs are labeled and never saved: no history, dashboard, jar or saved level.

**Marbles.** A full test can earn over 200 marbles, too many to pour at once on her Chromebook. The results pour stops at 40, scaled; the count and the saved total are exact.

**Fixes from looking at the screenshots.**
- A test opened from low on the set-up page started scrolled down. It now starts at the top.
- The low-time notice had two icons.
- Times over an hour read like "93:33", and now read "1 h 34 min".
- The results line said "1 h 35 min on the clock", which elsewhere means the time allowed. It now says "1 h 36 min of the 1 h 40 min allowed". The Time stat beside it is the time on questions, which is a little less.
- The summary's level chart was too small, with labels off its lines. It is larger now, with the labels inside the chart.
- The right-answer dots looked smaller than the hollow misses, so they are a size up.

**Measured on the final build.**
- Bundle: main JS 481.8 kB (151.5 kB gzipped, +4.0 kB for the hooks, question picking and tab wiring), CSS 38.2 kB (8.2 kB gzipped). The full test and adaptive screens are one chunk of 24.9 kB (7.9 kB gzipped), loaded only when the tab is used or hovered.
- Frame rates (`fps.mjs full-test`, `fps.mjs adaptive`): every window is 60.0 fps at 6x. Opening the set-up takes 81 ms at 6x, answering 34 ms, a jump on the grid 21 ms, and an adaptive answer 35–83 ms. At 1x, the first adaptive answer dropped one or two frames in one of three runs: the browser repaints the answer buttons' color fade on the main thread. It is a 150 ms color change, as on every practice answer, with nothing else behind it.
- Contrast: seven new screens (set-up, a section with the finish notice, results, break, adaptive set-up, answered, summary with its table) pass in both themes. Lowest text is 4.69:1 light and 5.77:1 dark.
- Smoke test: 289 checks pass at 1x and 6x together (56 new), with no console errors. The new checks cover the set-up table, the saved Language time, starting at the top, keys, the clock counting down and pausing off screen, resuming after a reload, the finish check, the break, no way back to section 1, ending early, no repeated questions, logging once with marbles, the HUD's simulated test, the dashboard's full-test line, and adaptive level moves, recording, saving and resuming the level.
- Test note: the results score counts up, and the page holds a second, final copy for screen readers. The smoke test read both together ("12" for a score of 2 at 6x); it now reads the final copy, for sprints too.
- `scripts/_probe.mjs` (a one-off check of question picking, saving and levels) passed and was deleted.

## Build notes (original step 10: final performance and accessibility pass)

**What the brief asks.** Test every screen under 6x CPU throttling, with scrolling, answering and the jar smooth. Keep the first download small and report it. No 3D, backdrop blur, large soft shadows or animated gradients. Animate only transform and opacity. Large touch targets on the tablet layout, visible focus rings, full keyboard use.

**Static check.** No blur, filters, large shadows or animated gradients anywhere in `src/`. Every CSS animation (Home's load sequence, the dashboard's rise, chart fade and column growth) moves only transform and opacity. Motion's animations were checked the same way in F.5–F.7.

**New check: `scripts/audit.mjs`.** It visits all 23 screens and states, plus the dev HUD, and runs axe-core, a Tab walk, touch-target sizes and a 320 px reflow check. README has the details.

**What it found, and the fixes.**
- **Text fields and selects had no focus ring.** `inputBase` turned the outline off and only changed the 1 px edge color, too faint to follow. Fields now get the same 2 px ring as everything else, and their edge still turns blue.
- **The key button's spoken name didn't match its label** (WCAG 2.5.3, the one axe finding, on every screen). It showed "Add key" but was read as "No Gemini key. Paste a key", so a voice-control user saying "click Add key" got nothing. It is now "Add key, none saved yet" ("Gemini key, saved" once there is one).
- **Small targets on the tablet layout:** quiet text buttons ("Select all", "Put the example in the box"), the drawers' Close button, the file picker, the "Show as a table" toggles and the Import summaries were 26–40 px tall. They are 44 px on tablet now.
- **"Change goal" and "Add questions" were 20 px tall,** under the 24 px minimum on any layout. They sit inside sentences, so they now grow their tap area with vertical padding on an inline box (24 px, 44 px on tablet), which doesn't spread the lines apart.
- **Sideways scrolling at 320 px.** On the dashboard, the "Score history for" switch (four choices since step 9) and the open six-column section table pushed the page 145 px wide. The switch now scrolls inside its own pill when it can't fit, and the tables scroll in their own box (Chrome lets the keyboard scroll them too). Import's file picker overflowed by 26 px and is now capped to the width.
- **Dead code found on the way:** the dashboard's "Work on next" block set card classes that its entrance props then replaced, so it was always flat. That flat look is what was approved in step 8, so I kept it and removed the unused classes.

**Smaller first download.** The custom test builder and Import now load on first use, like the dashboard and the full test. Each is a 3.7 kB (gzipped) file fetched when her pointer, finger or keyboard reaches the tab.
- **Caught while measuring:** the first version showed each screen about 300 ms late. A `lazy()` screen suspends once even when its code is already in, and React then waits for its reveal timer. The dashboard had avoided this since step 8 by rendering the loaded screen directly, and the two new screens now do the same.
- `fps.mjs` used to count a screen as shown at the first new frame, which hid the delay. A screen opening now counts as shown only once its heading is on the page.

**Startup, profiled at 6x.** On a cold load the Home heading shows at about 600 ms. The main script runs about 260 ms of CPU in total, and building the question bank (checking the built-in questions and generating 230 math questions) is about 50 ms of that. That's under 10 ms at normal speed, so it stays as it is. No font file loads after Home: both fonts' Latin files cover every screen.

**Measured on the final build.**
- **First download:** main JS 462.8 kB (146.6 kB gzipped, down 4.9 kB from step 9), CSS 38.4 kB (8.3 kB gzipped). Loaded on demand:
  - Motion's features: 37.9 kB
  - matter-js and the jar: 28.2 kB
  - the full test and adaptive screens: 8.0 kB
  - Lenis: 6.3 kB
  - the dashboard: 5.7 kB
  - confetti: 4.2 kB
  - custom test: 3.7 kB
  - Import: 3.7 kB
  - the dev HUD: 1.8 kB

  React DOM is about 57 kB of the main bundle.
- **Frame rates** (`screenshots/fps-report.txt`): all 41 windows run at 60.0 fps with no dropped frames, at 1x and at 6x. That covers every animation, scrolling on every screen and every screen opening. At 6x:
  - a screen opens in 56–131 ms
  - an answer's feedback shows in 31–44 ms (82 ms for an adaptive answer, which also moves the level)
  - the next question comes in 16–29 ms

  One window at 6x has a single late frame, the streak-of-5 pop.
- **Accessibility audit:** every check passes on all 23 screens, and axe passes in both themes and on the HUD.
- **Contrast:** passes in both themes.
- **Smoke test:** 289 checks pass at 1x and 6x, with no console errors and no long tasks at 1x. At 6x, Home shows in about 610 ms.
  - The physics jar took over 0.8 s, 2.4 s and 8.4 s after Home in three runs. This is the headless throttling artifact from F.7: emulated throttling starves the idle time the jar waits for, and the drawn jar shows until then.

## Everything changed from the brief, and why

The final list for Phase 2, gathered from each step's notes.

**Color and type**
- Five briefed shades failed WCAG AA and were changed (F.1):
  - success `#1A754D`
  - error `#B42C49`
  - quant section `#B07A0E`, then `#AD780E` in F.7
  - reading section `#1A8C7F`
  - dark verbal `#5B70E0`
- New tokens:
  - `--field` for text-field edges, because `--line` is too faint for WCAG 1.4.11.
  - `--reward-edge` outlines the marigold flame.
  - F.7 moved `--field`, `--warning` and `--reward-edge` a few shades, to pass 3:1 on the inset color too.
- Warning is never text in light mode (2.92 to 3.53:1). It's used for the ring and icons only, and warning messages use ink with an icon.
- Placeholder text uses muted ink, not Tailwind's half-transparent default (F.7).
- Bricolage loads without its optical-size axis (F.2), saving about 53 kB.
- The Import screen's JSON box and its field names stay monospace, because they are code she types. Multiplication dots in math stay, because they are math notation.

**Layout and screens**
- "Regenerate with AI" moved to Import, as "Ask Gemini for new questions". Dark mode and layout moved into Settings (F.2).
- Practice topics are a select, not a row of pills. The custom test builder keeps tiles only for its two-way source choice (F.2, F.3).
- Home's goal, streak and recent list needed an activity log, so one was added (F.1 open decision 1, approved).
- The optional "start a new jar and keep trophies" was not built (F.4).
- The settings and key drawers open and close at once, with no slide.

**Motion**
- Some feedback isn't transform or opacity:
  - The check mark and the timer ring animate an SVG stroke.
  - Options, the ring and the timer digits change color over 150 to 200 ms, also with reduced motion: the brief's "brief color change".
  - Both are small and cause paint, not layout.
- Some sequences run longer than 250 ms:
  - The streak sparks take 500 ms.
  - The results count-up and bars take about 1.3 s, once per run.
  - Each step stays in its limit.
- The panel's 1 px border scales slightly during its 240 ms layout animation. On the tablet layout, moving between a passage question and a plain one looks like a short wipe (F.5).
- Timed tests are calm:
  - No layout animation.
  - No jar while running.
  - Timed custom tests with instant answers pour on results instead of dropping live (F.4).
- Home's load sequence is CSS, not Motion, so it never waits on Motion's lazy file (F.6). One of its sections isn't GPU-accelerated in Chrome, but it still holds 60 fps at 6x.
- The physics jar, Motion's features and Lenis wait for Home's load sequence, and the first render waits up to 400 ms for the fonts (F.6).
- "Reduce animations" defaults on at 2 or fewer cores or 4 GB or less, not the brief's 4 cores (approved in F.1, settled in F.7 above).
- The physics jar settles in idle time, so under heavy CPU load it takes over from the still jar later. It looks the same meanwhile (F.6, F.7).

**Behavior kept on purpose**
- Results jar: before the save lands, it shows saved marbles plus this test's, so it's in the first frame (F.7). The save is unchanged.
- No functionality, question logic, scoring, key tab or HUD behavior changed in Phase 2. The HUD only gained "simulated run" handling, so forced answers never add marbles, as the original brief requires.

## Final content pass (2026-12-13)

**Fixed in existing questions**
- Hydrothermal vents passage: the 1977 Galápagos vents seep warm water. The 700°F "plumes" and "blind shrimp" belong to other vent fields, so they were removed.
- 1906 earthquake passage: the rupture is "nearly 300 miles". Lawson's team recorded the offsets, and Reid developed the theory from them.
- Fog passage: "towering needles" now reads "the needles of the towering trees".
- Parks passage: "native oak woodlands" is now "wooded groves". Golden Gate Park is mostly planted.
- Analogies: APPRENTICE : MASTER :: STUDENT : Teacher (was "Mentor"). The chisel item's odd distractor "Carpenter's nail" is now "Plumber".
- Antonym options are now in parallel form ("Wilt", not "Wilted").
- Explanations: the 3, 7, 15... series item and *laconic* explanations are clearer.
- Slide-rule item: dropped a distractor that might be true.
- Generator: the squares-series explanation now reads "perfect square plus k".
- UI wording that said "real test" or "official" now names the HSPT instead (the honesty scan caught it).

**New original questions (118)**
- HSPT Reading: 22 phrase vocabulary items and 7 passages (34 questions). Reading total: 63.
- HSPT Language: 20 usage find-the-mistake, 10 spelling, 10 composition and 6 choose-the-correct items. Language total: 60.
- Star Reading:
  - 8 Vocab in Context. Total: 20.
  - 2 Inference passages (8 questions). Total: 14.
- Every HSPT section now fills a full test, so no section runs short.

**Sharing**
- `base: './'` in vite.config.js, so `dist/` works at any address.
- Checked by serving `dist/` under a subfolder in Edge: it loaded, and the full test listed all five sections in full, with no errors.

**Results**
- `npm run check`: all checks pass.
- Smoke: 289 checks pass at 1x and 6x.
- Audit: every check passes.
- Main JS: 543.8 kB (161.7 kB gzip). It grew by 15 kB gzip, from the question text.