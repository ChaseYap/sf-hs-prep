// Renders Gemini replies: ### headings, bullet lines and **bold** (ported from legacy FormattedAIText).
export function FormattedAIText({ text }) {
  if (!text) return null;
  return (
    <div className="max-w-[68ch] space-y-2.5">
      {text.split('\n').map((line, i) => {
        const trimmed = line.trim();
        if (!trimmed) return <div key={i} className="h-1" />;

        if (/^#{1,4}\s+/.test(trimmed)) {
          return (
            <h4 key={i} className="pt-2 t-heading first:pt-0">
              {trimmed.replace(/^#{1,4}\s+/, '').replace(/\*\*/g, '')}
            </h4>
          );
        }

        const isBullet = /^[-*•]\s+/.test(trimmed);
        const content = isBullet ? trimmed.replace(/^[-*•]\s+/, '') : trimmed;
        const segments = content.split(/(\*\*[^*]+\*\*)/g).map((seg, idx) =>
          seg.startsWith('**') && seg.endsWith('**') ? <strong key={idx}>{seg.slice(2, -2)}</strong> : <span key={idx}>{seg}</span>,
        );

        return isBullet ? (
          <div key={i} className="flex items-start gap-2 pl-1">
            <span aria-hidden="true" className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-ink-muted" />
            <p className="flex-1">{segments}</p>
          </div>
        ) : (
          <p key={i}>{segments}</p>
        );
      })}
    </div>
  );
}

/** Loading / error / text box for one AI request. state = { loading, text, error }. */
export function AiPanel({ title, state, loadingText }) {
  if (!state || (!state.loading && !state.text && !state.error)) return null;
  return (
    <div className="mt-5 rounded-soft border border-line bg-surface p-5" aria-live="polite">
      <div className="mb-3 t-small font-semibold text-ink-muted">{title}</div>
      {state.loading && <p className="text-ink-muted">{loadingText}</p>}
      {state.error && <p className="font-medium text-error">{state.error}</p>}
      {state.text && <FormattedAIText text={state.text} />}
    </div>
  );
}

export const idleAi = { loading: false, text: '', error: '' };
