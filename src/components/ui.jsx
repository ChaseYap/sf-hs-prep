// Shared building blocks (tokens in styles/tokens.css). Hairlines instead of boxes and shadows.
// Shape encodes role: pills (rounded-full) act, rounded-soft holds content, rounded-tight holds data.
import { useId, useRef } from 'react';
import { m } from 'motion/react';
import { CircleAlert, Info, TriangleAlert, Check, X } from 'lucide-react';
import { useUi } from '../hooks/useSettings.js';
import { sectionColor } from '../config/exams.js';
import { useMagnetic } from './pointerFx.jsx';

const VARIANTS = {
  primary: 'rounded-full bg-primary text-primary-ink hover:bg-[color-mix(in_srgb,var(--primary)_86%,var(--ink))]',
  secondary: 'rounded-full border border-line bg-transparent text-ink hover:border-field hover:bg-surface',
  quiet: 'u-link rounded-tight text-primary',
};

/** Primary buttons lean toward a nearby mouse pointer (useMagnetic). */
export function Button({ variant = 'secondary', size, className = '', ...props }) {
  const { isTablet } = useUi();
  const ref = useRef(null);
  useMagnetic(ref, variant === 'primary');
  const big = size === 'lg' || isTablet;
  const pad = variant === 'quiet' ? `${isTablet ? 'min-h-11' : 'min-h-10'} px-1` : big ? 'min-h-12 px-7' : 'min-h-11 px-6';
  return (
    <button
      ref={ref}
      type="button"
      className={`press inline-flex items-center justify-center gap-2 text-base font-semibold disabled:cursor-not-allowed disabled:opacity-50 ${pad} ${VARIANTS[variant]} ${className}`}
      {...props}
    />
  );
}

export function Card({ className = '', children, ...props }) {
  return (
    <section className={`rounded-stage border border-line bg-surface p-6 sm:p-8 ${className}`} {...props}>
      {children}
    </section>
  );
}

/** Topic: a section-colored dot beside the name, in ink (color never carries the meaning alone). */
export function SectionTag({ section, className = '' }) {
  return (
    <span data-section-tag className={`inline-flex items-center gap-2 t-small font-semibold text-ink ${className}`}>
      <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: sectionColor(section) }} />
      {section}
    </span>
  );
}

export function Chip({ children, className = '', ...props }) {
  return (
    <span className={`rounded-tight border border-line px-2 py-0.5 t-tag text-ink-muted ${className}`} {...props}>
      {children}
    </span>
  );
}

const NOTICE = {
  info: { Icon: Info, edge: 'border-line', icon: 'text-ink-muted' },
  success: { Icon: Check, edge: 'border-success', icon: 'text-success' },
  error: { Icon: CircleAlert, edge: 'border-error', icon: 'text-error' },
  warning: { Icon: TriangleAlert, edge: 'border-warning', icon: 'text-warning' },
};

/** Status message: the icon and edge carry the tone; the text stays ink so it always reads. */
export function Notice({ tone = 'info', children, onDismiss }) {
  const { Icon, edge, icon } = NOTICE[tone];
  const { isTablet } = useUi();
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`flex items-start gap-3 rounded-soft border bg-surface px-4 py-3 t-small text-ink ${edge}`}>
      <Icon aria-hidden="true" size={18} strokeWidth={2.25} className={`mt-px shrink-0 ${icon}`} />
      <div className="flex-1">{children}</div>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className={`shrink-0 rounded-tight text-ink-muted hover:text-ink ${isTablet ? '-m-3.5 p-3.5' : '-m-1 p-1'}`} aria-label="Dismiss">
          <X aria-hidden="true" size={16} />
        </button>
      )}
    </div>
  );
}

export function FieldLabel({ children, htmlFor }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block t-small font-semibold text-ink">
      {children}
    </label>
  );
}

/** Text fields and selects: tight corners, and a --field edge that meets the 3:1 rule for controls. */
/** inputBase has no width, so a caller can pick one without two width classes fighting. */
// Focused fields keep the global 2 px focus ring (index.css) and also turn their edge blue.
export const inputBase = 'rounded-tight border border-field bg-surface px-3 text-ink focus:border-primary';
export const inputClass = `${inputBase} w-full py-2 text-base`;

/** Segmented choice (track switch, theme, layout): a pill group of aria-pressed buttons whose
 *  selected pill slides to the new choice. */
export function Segmented({ label, value, options, onChange, className = '' }) {
  const { isTablet } = useUi();
  const pill = useId();
  return (
    // On a very narrow screen a long group scrolls inside its own pill instead of widening the page.
    <div role="group" aria-label={label} className={`inline-flex max-w-full overflow-x-auto rounded-full border border-line p-[3px] ${className}`}>
      {options.map(([id, text]) => (
        <button
          key={id}
          type="button"
          aria-pressed={value === id}
          onClick={() => onChange(id)}
          className={`press relative shrink-0 whitespace-nowrap rounded-full px-4 t-small font-semibold ${isTablet ? 'min-h-11' : 'min-h-8'} ${
            value === id ? 'text-primary-ink' : 'text-ink-muted hover:text-ink'
          }`}
        >
          {value === id && (
            <m.span
              layoutId={pill}
              aria-hidden="true"
              data-backdrop=""
              className="absolute inset-0 rounded-full bg-ink"
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
            />
          )}
          <span className="relative">{text}</span>
        </button>
      ))}
    </div>
  );
}
