import { useEffect, useRef } from 'react';
import { KeyRound, Settings } from 'lucide-react';
import { m } from 'motion/react';
import { brand } from '../brand.ts';
import { EXAMS, EXAM_IDS } from '../config/exams.js';
import { useUi } from '../hooks/useSettings.js';
import { Segmented } from './ui.jsx';

// The EXAM tab is the full test on the HSPT track and adaptive practice on the Lowell Star track.
export const MODES = [
  ['HOME', 'Home'],
  ['INFINITE', 'Practice'],
  ['SPRINT', 'Sprint'],
  ['CUSTOM', 'Custom test'],
  ['EXAM', { HSPT: 'Full test', STAR: 'Adaptive' }],
  ['DASHBOARD', 'Progress'],
  ['IMPORT', 'Import'],
];
export const modeLabel = (id, exam) => {
  const label = MODES.find((m) => m[0] === id)?.[1] ?? id;
  return typeof label === 'string' ? label : label[exam];
};

function HeaderButton({ children, ...props }) {
  const { isTablet } = useUi();
  return (
    <button
      type="button"
      className={`press inline-flex items-center justify-center gap-2 rounded-full px-3 t-small font-semibold text-ink-muted hover:bg-surface-2 hover:text-ink max-sm:min-h-11 max-sm:min-w-11 ${isTablet ? 'min-h-11' : 'min-h-9'}`}
      {...props}
    >
      {children}
    </button>
  );
}

/** Wordmark, track switch, settings and key; then the study modes as tabs with a sliding line. */
export function Header({ exam, onExam, mode, onMode, onModeIntent, hasKey, onOpenKey, onOpenSettings }) {
  const { isTablet } = useUi();
  // Phones: the tabs scroll sideways, so bring the current one into view when the screen changes.
  const navRef = useRef(null);
  useEffect(() => {
    const nav = navRef.current;
    const tab = nav?.querySelector('[aria-current="page"]');
    if (!nav || !tab || nav.scrollWidth <= nav.clientWidth) return;
    const n = nav.getBoundingClientRect();
    const t = tab.getBoundingClientRect();
    if (t.left < n.left || t.right > n.right - 40) nav.scrollLeft += t.left - n.left - (n.width - t.width) / 2;
  }, [mode]);
  return (
    <header className="border-b border-line">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        {/* Phones: the name and the two buttons (icons only) share the first row, the track switch */}
        {/* takes the second. Wider: all on one row. */}
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-5">
          <p className="font-display text-[1.75rem] font-[460] leading-none tracking-[-0.03em]">{brand.name}</p>
          <div className="order-3 w-full sm:order-none sm:w-auto">
            <Segmented label="Test track" value={exam} options={EXAM_IDS.map((id) => [id, EXAMS[id].label])} onChange={onExam} />
          </div>
          <div className="ml-auto flex items-center gap-1">
            <HeaderButton onClick={onOpenSettings} aria-label="Settings">
              <Settings aria-hidden="true" size={17} strokeWidth={1.75} />
              <span className="hidden sm:inline">Settings</span>
            </HeaderButton>
            <HeaderButton onClick={onOpenKey} aria-label={hasKey ? 'Gemini key, saved' : 'Add key, none saved yet'}>
              <KeyRound aria-hidden="true" size={17} strokeWidth={1.75} />
              <span className="hidden sm:inline">{hasKey ? 'Gemini key' : 'Add key'}</span>
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${hasKey ? 'bg-success' : 'bg-warning'}`} />
            </HeaderButton>
          </div>
        </div>
        <nav ref={navRef} aria-label="Study mode" className="nav-strip -mx-3 mt-3 flex overflow-x-auto">
          {MODES.map(([id]) => {
            const active = mode === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={active ? 'page' : undefined}
                onClick={() => onMode(id)}
                // Pointer over, touch or focus: a screen whose code loads on demand starts loading now.
                onPointerEnter={() => onModeIntent?.(id)}
                onPointerDown={() => onModeIntent?.(id)}
                onFocus={() => onModeIntent?.(id)}
                className={`relative whitespace-nowrap px-3 font-semibold transition-colors duration-[180ms] ${isTablet ? 'py-3.5' : 'py-3'} t-small ${
                  active ? 'text-ink' : 'text-ink-muted hover:text-ink'
                }`}
              >
                {modeLabel(id, exam)}
                {active && (
                  <m.span
                    layoutId="nav-line"
                    aria-hidden="true"
                    className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-accent"
                    transition={{ type: 'spring', stiffness: 500, damping: 40 }}
                  />
                )}
              </button>
            );
          })}
        </nav>
      </div>
    </header>
  );
}
