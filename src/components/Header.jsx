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
      className={`press inline-flex items-center gap-2 rounded-full px-3 t-small font-semibold text-ink-muted hover:bg-surface-2 hover:text-ink ${isTablet ? 'min-h-11' : 'min-h-9'}`}
      {...props}
    >
      {children}
    </button>
  );
}

/** Wordmark, track switch, settings and key; then the study modes as tabs with a sliding line. */
export function Header({ exam, onExam, mode, onMode, onModeIntent, hasKey, onOpenKey, onOpenSettings }) {
  const { isTablet } = useUi();
  return (
    <header className="border-b border-line">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-8 gap-y-3 pt-5">
          <p className="font-display text-[1.75rem] font-[460] leading-none tracking-[-0.03em]">{brand.name}</p>
          <Segmented label="Test track" value={exam} options={EXAM_IDS.map((id) => [id, EXAMS[id].label])} onChange={onExam} />
          <div className="ml-auto flex items-center gap-1">
            <HeaderButton onClick={onOpenSettings}>
              <Settings aria-hidden="true" size={17} strokeWidth={1.75} />
              Settings
            </HeaderButton>
            <HeaderButton onClick={onOpenKey} aria-label={hasKey ? 'Gemini key, saved' : 'Add key, none saved yet'}>
              <KeyRound aria-hidden="true" size={17} strokeWidth={1.75} />
              {hasKey ? 'Gemini key' : 'Add key'}
              <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${hasKey ? 'bg-success' : 'bg-warning'}`} />
            </HeaderButton>
          </div>
        </div>
        <nav aria-label="Study mode" className="-mx-3 mt-3 flex overflow-x-auto">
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
                    className="absolute inset-x-3 -bottom-px h-[2px] rounded-full bg-primary"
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
