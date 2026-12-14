import { KeyRound, Settings } from 'lucide-react';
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

/** Wordmark, track switch, settings and key; then the study modes as tabs. */
export function Header({ exam, onExam, mode, onMode, onModeIntent, hasKey, onOpenKey, onOpenSettings }) {
  const { isTablet } = useUi();
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto max-w-6xl px-4">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-3 pt-4">
          <p className="font-display text-[1.3125rem] font-[720] leading-none [font-stretch:85%]">SF High School Prep</p>
          <Segmented label="Test track" value={exam} options={EXAM_IDS.map((id) => [id, EXAMS[id].label])} onChange={onExam} />
          <div className="ml-auto flex items-center gap-1">
            <HeaderButton onClick={onOpenSettings}>
              <Settings aria-hidden="true" size={18} />
              Settings
            </HeaderButton>
            <HeaderButton onClick={onOpenKey} aria-label={hasKey ? 'Gemini key, saved' : 'Add key, none saved yet'}>
              <KeyRound aria-hidden="true" size={18} />
              {hasKey ? 'Gemini key' : 'Add key'}
              <span aria-hidden="true" className={`h-2 w-2 rounded-full ${hasKey ? 'bg-success' : 'bg-warning'}`} />
            </HeaderButton>
          </div>
        </div>
        <nav aria-label="Study mode" className="mt-2 flex gap-1 overflow-x-auto">
          {MODES.map(([id]) => (
            <button
              key={id}
              type="button"
              aria-current={mode === id ? 'page' : undefined}
              onClick={() => onMode(id)}
              // Pointer over, touch or focus: a screen whose code loads on demand starts loading now.
              onPointerEnter={() => onModeIntent?.(id)}
              onPointerDown={() => onModeIntent?.(id)}
              onFocus={() => onModeIntent?.(id)}
              className={`whitespace-nowrap border-b-2 px-3 font-semibold ${isTablet ? 'py-3.5' : 'py-2.5'} t-small ${
                mode === id ? 'border-primary text-ink' : 'border-transparent text-ink-muted hover:text-ink'
              }`}
            >
              {modeLabel(id, exam)}
            </button>
          ))}
        </nav>
      </div>
    </header>
  );
}
