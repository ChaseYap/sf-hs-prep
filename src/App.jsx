import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LazyMotion, MotionConfig } from 'motion/react';
import { brand } from './brand.ts';
import { afterIntro } from './lib/introGate.js';
import { finePointer, pageEnter } from './components/pointerFx.jsx';
import { loadMotionFeatures } from './components/anim.jsx';
import { EXAMS, SIM_LANGUAGE_MINUTES_DEFAULT, SPRINT_COUNT, SPRINT_TOTAL_SECONDS, defaultCustomConfig } from './config/exams.js';
import { UiContext, useLayout, useReduceMotion, useTheme } from './hooks/useSettings.js';
import { useGemini } from './hooks/useGemini.js';
import { useQuestionBank } from './hooks/useQuestionBank.js';
import { useTestSession } from './hooks/useTestSession.js';
import { useInfinitePractice } from './hooks/useInfinitePractice.js';
import { useSimulation } from './hooks/useSimulation.js';
import { useAdaptive } from './hooks/useAdaptive.js';
import { planSimulation } from './lib/simulation.js';
import { InputContext, createKonamiTracker, isTypingTarget } from './lib/input.js';
import { pickBalanced } from './lib/pick.js';
import { randInt, shuffleArray } from './lib/random.js';
import { customTestPrompt } from './lib/ai/prompts.js';
import { droppedNote, parseAiQuestions } from './lib/ai/parse.js';
import { generateAiBatch } from './lib/ai/regenerate.js';
import { Header } from './components/Header.jsx';
import { ApiKeyDrawer } from './components/ApiKeyDrawer.jsx';
import { SettingsDrawer } from './components/SettingsDrawer.jsx';
import { devHudEnabled } from './lib/devFlags.js';
import { KEYS, readString, writeString } from './lib/storage.js';
import { useProgress } from './hooks/useProgress.js';
import { Home } from './modes/Home.jsx';
import { InfinitePractice } from './modes/InfinitePractice.jsx';
import { Sprint } from './modes/Sprint.jsx';

// Developer HUD: dev builds, or ?dev=1 in production (read once at load). Loaded on demand.
const HUD_ENABLED = devHudEnabled();
const DevHud = lazy(() => import('./components/DevHud.jsx').then((m) => ({ default: m.DevHud })));
const FpsMeter = lazy(() => import('./components/DevHud.jsx').then((m) => ({ default: m.FpsMeter })));
// Screens whose code loads the first time she opens them (see setMode): the dashboard and its
// charts, the Full test / Adaptive tab, the custom test builder and Import. Their state lives here,
// so a test in progress survives a tab switch. Home, practice and the sprint are in the main bundle.
const LOADERS = {
  DASHBOARD: () => import('./modes/Dashboard.jsx'),
  EXAM: () => import('./modes/ExamMode.jsx'),
  CUSTOM: () => import('./modes/CustomTest.jsx'),
  IMPORT: () => import('./modes/ImportQuestions.jsx'),
};
const loaded = {};
const loadMode = (m) => LOADERS[m]().then((mod) => (loaded[m] = mod));
const LazyDashboard = lazy(() => loadMode('DASHBOARD').then((m) => ({ default: m.Dashboard })));
const LazyCustomTest = lazy(() => loadMode('CUSTOM').then((m) => ({ default: m.CustomTest })));
const LazyImport = lazy(() => loadMode('IMPORT').then((m) => ({ default: m.ImportQuestions })));
const LazyFullTest = lazy(() => loadMode('EXAM').then((m) => ({ default: m.FullTest })));
const LazyAdaptive = lazy(() => loadMode('EXAM').then((m) => ({ default: m.Adaptive })));

const sectionIds = (exam) => EXAMS[exam].sections.map((s) => s.id);
/** A sprint mixes every section of the track evenly, never repeating a question. */
const pickSprint = (pool, exam) => pickBalanced(pool, sectionIds(exam), SPRINT_COUNT);

const SWIPE_MIN_PX = 65;
const SWIPE_MAX_MS = 600;

export default function App() {
  const theme = useTheme();
  const layout = useLayout();
  const motionSetting = useReduceMotion();
  const reduceMotion = motionSetting.reduce;
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Why the key drawer opened by itself: Google refused the saved key (shown at the top of it).
  const [keyProblem, setKeyProblem] = useState('');
  // No key, or a refused one: every AI button lands in the key drawer instead of waiting.
  const gemini = useGemini({
    onKeyProblem: (message) => {
      setKeyProblem(message);
      setSettingsOpen(false);
      setDrawerOpen(true);
    },
  });
  const progress = useProgress();
  const [settingsOpen, setSettingsOpen] = useState(false);

  const store = useQuestionBank();
  const { bank } = store;
  const [exam, setExam] = useState('HSPT'); // 'HSPT' | 'STAR'
  // 'HOME' | 'INFINITE' | 'SPRINT' | 'CUSTOM' | 'EXAM' (Full test or Adaptive) | 'DASHBOARD' | 'IMPORT'
  const [mode, setModeState] = useState('HOME');
  // Screen changes cross-fade with an 8 px rise (View Transitions API, under 400 ms; see
  // main#main in index.css). Without the API, Motion's WAAPI animate plays the same entrance.
  // Never with reduced animations. The DOM updates at once (flushSync), so input is never held.
  const reduceRef = useRef(reduceMotion);
  reduceRef.current = reduceMotion;
  const modeRef = useRef(mode);
  modeRef.current = mode;
  const mainRef = useRef(null);
  const setModeNow = useCallback((m) => {
    if (modeRef.current === m || reduceRef.current) {
      setModeState(m);
    } else if (document.startViewTransition) {
      document.startViewTransition(() => flushSync(() => setModeState(m)));
    } else {
      setModeState(m);
      requestAnimationFrame(() => pageEnter(mainRef.current));
    }
  }, []);
  // Lazy screens: the first time, their code loads before the screen switches, so they render at
  // once: a Suspense fallback would hold the screen back about 300 ms (React's reveal throttle).
  // A newer choice cancels a switch still waiting for the code.
  const prefetchMode = useCallback((m) => {
    if (LOADERS[m] && !loaded[m]) loadMode(m).catch(() => {});
  }, []);
  const modeRequest = useRef(0);
  const setMode = useCallback((m) => {
    const req = ++modeRequest.current;
    if (!LOADERS[m] || loaded[m]) {
      setModeNow(m);
      return;
    }
    loadMode(m).then(
      () => req === modeRequest.current && setModeNow(m),
      () => req === modeRequest.current && setModeNow(m), // offline: the Suspense path retries
    );
  }, [setModeNow]);

  const { recordPracticeAnswer, recordTest } = progress;
  const practice = useInfinitePractice(bank, exam, {
    active: mode === 'INFINITE',
    onAnswer: (q, correct, seconds) => recordPracticeAnswer({ exam, section: q.section, correct, seconds }),
  });
  const sprint = useTestSession(mode === 'SPRINT');
  const custom = useTestSession(mode === 'CUSTOM');
  // Full HSPT test (saved in this browser while in progress) and adaptive Star practice.
  const sim = useSimulation(mode === 'EXAM' && exam === 'HSPT');
  const adaptive = useAdaptive(bank.STAR, {
    active: mode === 'EXAM' && exam === 'STAR',
    onAnswer: (q, correct, seconds) => recordPracticeAnswer({ exam: 'STAR', section: q.section, correct, seconds }),
  });

  // Finished sprints and custom tests go into saved progress once (never simulated HUD runs).
  // Layout effects: the re-render this save causes is folded into the results' first frame
  // instead of landing in the next one, while the count-up and bars have started.
  const sprintState = sprint.state;
  const customState = custom.state;
  useLayoutEffect(() => {
    const s = sprintState;
    if (s.status !== 'FINISHED' || s.meta.simulated || !s.questions.length) return;
    recordTest({ kind: 'sprint', exam: s.questions[0].exam, questions: s.questions, answers: s.answers, timeSpent: s.timeSpent, startedAt: s.startedAt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sprintState.status, sprintState.startedAt, recordTest]);
  useLayoutEffect(() => {
    const s = customState;
    if (s.status !== 'FINISHED' || s.meta.simulated || !s.questions.length) return;
    recordTest({ kind: 'custom', exam: s.questions[0].exam, questions: s.questions, answers: s.answers, timeSpent: s.timeSpent, startedAt: s.startedAt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [customState.status, customState.startedAt, recordTest]);
  const simState = sim.state;
  useLayoutEffect(() => {
    const s = simState;
    if (s.status !== 'FINISHED' || s.meta.simulated || !s.questions.length) return;
    recordTest({ kind: 'full', exam: 'HSPT', questions: s.questions, answers: s.answers, timeSpent: s.timeSpent, startedAt: s.startedAt });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [simState.status, simState.startedAt, recordTest]);

  const [customConfig, setCustomConfig] = useState(() => ({ HSPT: defaultCustomConfig('HSPT'), STAR: defaultCustomConfig('STAR') }));
  const [customGen, setCustomGen] = useState({ loading: false, error: '' });
  const genRequest = useRef(0);

  const [regen, setRegen] = useState({ loading: false, status: '', error: '' });

  // The custom cursor: mouse and trackpad only, never with reduced animations, loaded after
  // Home's load sequence.
  const [Cursor, setCursor] = useState(null);
  useEffect(() => {
    if (reduceMotion || !finePointer()) return undefined;
    let cancelled = false;
    afterIntro
      .then(() => import('./components/cursor.jsx'))
      .then((mod) => !cancelled && setCursor(() => mod.default))
      .catch(() => {}); // the system cursor is fine
    return () => {
      cancelled = true;
    };
  }, [reduceMotion]);

  const [hudOpen, setHudOpen] = useState(false);
  const [hudTarget, setHudTarget] = useState(25);
  // The HUD's FPS counter, remembered across reloads so a page load can be measured too.
  const [fpsOn, setFpsOn] = useState(() => HUD_ENABLED && readString(KEYS.devFps) === 'on');
  const toggleFps = (on) => {
    setFpsOn(on);
    writeString(KEYS.devFps, on ? 'on' : null);
  };
  // Whether Force right / Force wrong count as real answers (saved, counted in progress) for testing.
  // On by default; when off they make the run "Simulated" (labeled, never saved).
  const [countForced, setCountForced] = useState(() => readString(KEYS.devCountForced) !== 'off');
  const toggleCountForced = (on) => {
    setCountForced(on);
    writeString(KEYS.devCountForced, on ? null : 'off');
  };

  /** Every AI button opens the key drawer instead of failing when no key is saved. */
  const requireKey = useCallback(() => {
    if (gemini.hasKey) return true;
    setDrawerOpen(true);
    return false;
  }, [gemini.hasKey]);

  // ------------------------------------------------------------------ input
  const inputSlot = useRef(null); // the active mode's handlers (see useModeInput)
  const anyDrawerOpen = drawerOpen || settingsOpen;
  const drawerOpenRef = useRef(anyDrawerOpen);
  useEffect(() => {
    drawerOpenRef.current = anyDrawerOpen;
  }, [anyDrawerOpen]);

  useEffect(() => {
    // Without the HUD there is no tracker, so B and A always reach the question.
    const konami = HUD_ENABLED ? createKonamiTracker() : null;
    const onKeyDown = (e) => {
      if (isTypingTarget(e.target)) return;
      const step = konami?.(e.key);
      if (step === 'complete') {
        e.preventDefault();
        setHudOpen((o) => !o);
        return;
      }
      if (step === 'consumed') return;
      if (drawerOpenRef.current) return;
      inputSlot.current?.key(e);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const touch = useRef(null);
  const onTouchStart = (e) => {
    if (e.touches.length !== 1) return;
    touch.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  };
  const onTouchEnd = (e) => {
    const start = touch.current;
    touch.current = null;
    if (!start || e.changedTouches.length !== 1 || anyDrawerOpen) return;
    const dx = e.changedTouches[0].clientX - start.x;
    const dy = e.changedTouches[0].clientY - start.y;
    // Deliberate horizontal swipe only: far enough, mostly sideways, quick.
    if (Math.abs(dx) < SWIPE_MIN_PX || Math.abs(dx) < Math.abs(dy) * 1.4 || Date.now() - start.t > SWIPE_MAX_MS) return;
    if (dx < 0) inputSlot.current?.swipeLeft();
    else inputSlot.current?.swipeRight();
  };

  // ------------------------------------------------------------------ actions
  const switchExam = (id) => {
    if (id === exam) return;
    genRequest.current++; // drop any custom test still generating for the old track
    setExam(id);
    practice.onExamSwitch();
    sprint.reset();
    custom.reset();
    setCustomGen({ loading: false, error: '' });
  };

  const startSprint = () => sprint.start(pickSprint(bank[exam], exam), SPRINT_TOTAL_SECONDS);

  const updateCustomConfig = (patch) => setCustomConfig((p) => ({ ...p, [exam]: { ...p[exam], ...patch } }));

  const startCustom = async () => {
    const cfg = customConfig[exam];
    if (!cfg.topics.length) {
      setCustomGen({ loading: false, error: 'Please check at least one topic to include in your custom test.' });
      return;
    }
    const begin = (questions, note = '') =>
      custom.start(questions, cfg.timed ? questions.length * cfg.secondsPerQuestion : 0, { config: { ...cfg }, note });

    if (cfg.source === 'BANK') {
      const pool = bank[exam].filter(
        (q) =>
          cfg.topics.includes(q.section) &&
          (cfg.difficulty === 'Mixed' || q.difficulty === cfg.difficulty) &&
          (cfg.origin === 'ALL' || q.origin === cfg.origin),
      );
      const questions = pickBalanced(pool, cfg.topics, cfg.questionCount);
      if (!questions.length) {
        setCustomGen({ loading: false, error: 'No questions match those choices. Try more topics, Mixed difficulty or all sources.' });
        return;
      }
      setCustomGen({ loading: false, error: '' });
      begin(questions);
      return;
    }

    if (!requireKey()) return;
    const req = ++genRequest.current;
    setCustomGen({ loading: true, error: '' });
    try {
      const { text } = await gemini.run(customTestPrompt(exam, cfg, store.examplePool(exam)), {
        maxOutputTokens: Math.max(2500, cfg.questionCount * 280),
        timeoutMs: 35000,
      });
      if (req !== genRequest.current) return;
      // Repeats of bank questions are allowed in a custom test; only malformed ones are dropped.
      const parsed = parseAiQuestions(text, { exam, sections: cfg.topics });
      const questions = parsed.items.slice(0, cfg.questionCount);
      if (!questions.length) throw new Error("None of Gemini's questions passed the checks. Please try again.");
      store.addAiItems(questions);
      const short = questions.length < cfg.questionCount ? ` This test has ${questions.length} questions instead of ${cfg.questionCount}.` : '';
      setCustomGen({ loading: false, error: '' });
      begin(questions, (droppedNote(parsed) + short).trim());
    } catch (err) {
      if (req !== genRequest.current) return;
      setCustomGen({ loading: false, error: err.message || 'Gemini could not make the test. Please try again.' });
    }
  };

  const regenerate = async () => {
    if (!gemini.hasKey) {
      setDrawerOpen(true);
      setRegen({ loading: false, status: '', error: 'Add your Gemini API key (top right) to have Gemini write new questions.' });
      return;
    }
    if (regen.loading) return;
    setRegen({ loading: true, status: 'Gemini is writing new questions for HSPT and Lowell Star...', error: '' });
    try {
      const all = [...store.examplePool('HSPT'), ...store.examplePool('STAR')];
      const res = await generateAiBatch(gemini.run, all, store.contentKeys());
      const added = store.addAiItems(res.items);
      store.refreshPractice();
      practice.onBankReplaced();
      const parts = [
        `Added ${added.length} new AI-generated question${added.length === 1 ? '' : 's'}${res.modelUsed ? ` (${res.modelUsed})` : ''} and new numbers for the math drills.`,
        'AI questions last until this page is closed or reloaded.',
        droppedNote(res),
        res.errors.length ? `One request failed: ${res.errors[0]}` : '',
      ];
      setRegen({ loading: false, status: parts.filter(Boolean).join(' '), error: '' });
    } catch (err) {
      setRegen({ loading: false, status: '', error: err.message || 'Gemini could not write new questions. Check your API key.' });
    }
  };

  // ------------------------------------------------------------------ dev HUD
  const devForce = (makeCorrect) => {
    const pick = (q) => (makeCorrect ? q.correctIndex : (q.correctIndex + 1) % 4);
    const fromHud = !countForced;
    if (mode === 'INFINITE') {
      practice.force(makeCorrect, { count: countForced });
    } else if (mode === 'SPRINT') {
      const s = sprint.state;
      if (s.status !== 'RUNNING') {
        startSprint();
        return;
      }
      const q = s.questions[s.idx];
      if (q) sprint.select(pick(q), { advance: true, fromHud });
    } else if (mode === 'CUSTOM' && custom.state.status === 'RUNNING') {
      const s = custom.state;
      const q = s.questions[s.idx];
      if (!q) return;
      const end = s.meta.config.feedbackMode === 'END';
      custom.select(pick(q), { lock: !end, advance: end, fromHud });
    } else if (mode === 'EXAM' && exam === 'STAR') {
      adaptive.force(makeCorrect, { count: countForced });
    } else if (mode === 'EXAM' && sim.state.status === 'RUNNING') {
      const q = sim.state.questions[sim.state.idx];
      if (q) sim.select(pick(q), { advance: true, fromHud });
    }
  };

  /** HUD: a finished full test (whatever the bank can fill) with about the target share right. */
  const devSimulateFull = () => {
    const plan = planSimulation(bank.HSPT, { languageMinutes: SIM_LANGUAGE_MINUTES_DEFAULT });
    if (!plan.questions.length) return;
    const share = Math.max(0, Math.min(SPRINT_COUNT, Number(hudTarget) || 0)) / SPRINT_COUNT;
    const answers = {};
    const timeSpent = {};
    plan.questions.forEach((q, i) => {
      const right = Math.random() < share;
      if (Math.random() < 0.03) return; // a few blanks
      answers[i] = right ? q.correctIndex : (q.correctIndex + 1) % 4;
      timeSpent[i] = randInt(8, 50);
    });
    const used = plan.sections.map((s) => Math.max(0, s.seconds - randInt(0, 120)));
    sim.simulate({ ...plan, startedAt: Date.now(), sIdx: plan.sections.length - 1, idx: 0, answers, timeSpent, secondsLeft: 0, used, meta: {} });
    setMode('EXAM');
  };

  const devAutoFinish = (score) => {
    const s = sprint.state;
    const reuse = mode === 'SPRINT' && s.status === 'RUNNING' && s.questions.length === SPRINT_COUNT;
    const questions = reuse ? s.questions : pickSprint(bank[exam], exam);
    const desired = Math.max(0, Math.min(SPRINT_COUNT, Number(score ?? hudTarget) || 0));
    const correctSet = new Set(shuffleArray(questions.map((_, i) => i)).slice(0, desired));
    const answers = {};
    const timeSpent = {};
    questions.forEach((q, i) => {
      const right = correctSet.has(i);
      answers[i] = right ? q.correctIndex : (q.correctIndex + 1) % 4;
      timeSpent[i] = right ? randInt(16, 32) : randInt(12, 48);
    });
    setMode('SPRINT');
    sprint.simulate({ questions, answers, timeSpent, totalSeconds: SPRINT_TOTAL_SECONDS, secondsLeft: randInt(140, 320) });
  };

  // ------------------------------------------------------------------ render
  const maxW = layout.isTablet ? 'max-w-5xl' : 'max-w-6xl';
  const shared = { exam, gemini, requireKey };
  const Dashboard = loaded.DASHBOARD ? loaded.DASHBOARD.Dashboard : LazyDashboard;
  const FullTest = loaded.EXAM ? loaded.EXAM.FullTest : LazyFullTest;
  const Adaptive = loaded.EXAM ? loaded.EXAM.Adaptive : LazyAdaptive;
  const CustomTest = loaded.CUSTOM ? loaded.CUSTOM.CustomTest : LazyCustomTest;
  const ImportQuestions = loaded.IMPORT ? loaded.IMPORT.ImportQuestions : LazyImport;
  const toImport = () => setMode('IMPORT');

  return (
    <UiContext.Provider value={{ isTablet: layout.isTablet, dark: theme.dark, reduceMotion }}>
      {/* Reduced motion: every Motion animation jumps to its end; CSS press scales are off too. */}
      <MotionConfig skipAnimations={reduceMotion} reducedMotion="never">
      <LazyMotion features={loadMotionFeatures} strict>
      <InputContext.Provider value={inputSlot}>
        <div
          data-layout={layout.isTablet ? 'tablet' : 'chromebook'}
          data-reduce-motion={reduceMotion ? '' : undefined}
          className={`flex min-h-screen flex-col ${layout.isTablet ? 'select-none sm:select-auto' : ''}`}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded-tight focus:bg-surface focus:px-3 focus:py-2">
            Skip to main content
          </a>

          <Header
            exam={exam}
            onExam={switchExam}
            mode={mode}
            onMode={setMode}
            onModeIntent={prefetchMode}
            hasKey={gemini.hasKey}
            onOpenKey={() => setDrawerOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
          />

          <main ref={mainRef} id="main" className={`mx-auto w-full flex-1 ${maxW} px-4 sm:px-6 ${mode === 'HOME' ? 'pb-20 pt-10 lg:pt-14' : 'py-8'}`}>
            {mode === 'HOME' && (
              <Home
                progress={progress}
                bank={bank}
                exam={exam}
                onPractice={(id) => {
                  if (id) switchExam(id);
                  setMode('INFINITE');
                }}
                onNavigate={setMode}
                onOpenSettings={() => setSettingsOpen(true)}
                onOpenProgress={() => setMode('DASHBOARD')}
                onProgressIntent={() => prefetchMode('DASHBOARD')}
              />
            )}
            {mode === 'DASHBOARD' && (
              <Suspense fallback={null}>
                <Dashboard
                  progress={progress}
                  exam={exam}
                  onPracticeSection={(section) => {
                    practice.setSectionFilter(section);
                    setMode('INFINITE');
                  }}
                />
              </Suspense>
            )}
            {mode === 'INFINITE' && <InfinitePractice practice={practice} total={progress.marbleTotal} jarLog={progress.jarLog} marbleCounts={progress.marbles} {...shared} />}
            {mode === 'SPRINT' && <Sprint session={sprint} onStart={startSprint} progress={progress} {...shared} />}
            {mode === 'CUSTOM' && (
              <Suspense fallback={null}>
                <CustomTest
                  session={custom}
                  progress={progress}
                  examBank={bank[exam]}
                  config={customConfig[exam]}
                  updateConfig={updateCustomConfig}
                  gen={customGen}
                  onStart={startCustom}
                  {...shared}
                />
              </Suspense>
            )}
            {mode === 'EXAM' && (
              <Suspense fallback={null}>
                {exam === 'HSPT' ? (
                  <FullTest sim={sim} bank={bank} progress={progress} onImport={toImport} {...shared} />
                ) : (
                  <Adaptive adaptive={adaptive} bank={bank} onImport={toImport} />
                )}
              </Suspense>
            )}
            {mode === 'IMPORT' && (
              <Suspense fallback={null}>
                <ImportQuestions store={store} regen={regen} onRegenerate={regenerate} onDismissRegen={() => setRegen({ loading: false, status: '', error: '' })} />
              </Suspense>
            )}
          </main>

          <footer className="border-t border-line">
            <div className={`mx-auto flex w-full ${maxW} flex-wrap items-baseline gap-x-6 gap-y-1 px-4 py-8 sm:px-6`}>
              <p className="font-display text-xl font-[460] tracking-[-0.02em]">{brand.name}</p>
              <p className="t-small text-ink-muted">{brand.tagline}</p>
              {brand.links.source && (
                <a href={brand.links.source} target="_blank" rel="noopener noreferrer" className="u-link -my-3 inline-block py-3 t-small text-ink-muted">
                  Source code
                </a>
              )}
            </div>
          </footer>

          <SettingsDrawer
            open={settingsOpen}
            onClose={() => setSettingsOpen(false)}
            theme={theme}
            motion={motionSetting}
            layout={layout}
            goal={progress.goal}
            onGoal={progress.setGoal}
            hasKey={gemini.hasKey}
            onOpenKey={() => {
              setSettingsOpen(false);
              setDrawerOpen(true);
            }}
          />
          <ApiKeyDrawer
            open={drawerOpen}
            onClose={() => {
              setDrawerOpen(false);
              setKeyProblem('');
            }}
            gemini={gemini}
            problem={keyProblem}
          />

          {HUD_ENABLED && hudOpen && (
            <Suspense fallback={null}>
              <DevHud
                mode={mode}
                target={hudTarget}
                setTarget={setHudTarget}
                onForce={devForce}
                onAutoFinish={devAutoFinish}
                onSimulateFull={exam === 'HSPT' ? devSimulateFull : null}
                fps={fpsOn}
                onFps={toggleFps}
                countForced={countForced}
                onCountForced={toggleCountForced}
                jarTotal={progress.marbleTotal}
                dark={theme.dark}
                onTheme={theme.toggle}
                onClose={() => setHudOpen(false)}
              />
            </Suspense>
          )}
          {Cursor && !reduceMotion && <Cursor />}
          {HUD_ENABLED && fpsOn && (
            <Suspense fallback={null}>
              <FpsMeter />
            </Suspense>
          )}
        </div>
      </InputContext.Provider>
      </LazyMotion>
      </MotionConfig>
    </UiContext.Provider>
  );
}
