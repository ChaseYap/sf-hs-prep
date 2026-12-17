import { useEffect, useState } from 'react';
import { GEMINI_MODELS } from '../config/geminiModels.js';
import { Drawer } from './Drawer.jsx';
import { Button, FieldLabel, Notice, inputClass } from './ui.jsx';

/** Slide-over for the Google AI Studio key. Same behavior as before; it now shares the Drawer shell. */
const KEY_PAGE = 'https://aistudio.google.com/apikey';

/** problem: why the app opened the drawer by itself (Google refused the saved key), or ''. */
export function ApiKeyDrawer({ open, onClose, gemini, problem = '' }) {
  const [input, setInput] = useState(gemini.apiKey);
  const [show, setShow] = useState(false);
  const [status, setStatus] = useState({ loading: false, ok: null, message: '' });

  useEffect(() => {
    if (open) setInput(gemini.apiKey);
    // Only when the drawer opens; gemini.apiKey changes while open come from this drawer.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => {
    // An AI button found the saved key refused: say so where the fix is.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (open && problem) setStatus({ loading: false, ok: false, message: problem });
  }, [open, problem]);

  const saveAndTest = async () => {
    const key = gemini.saveKey(input);
    setInput(key);
    if (!key) {
      setStatus({ loading: false, ok: false, message: 'Key cleared. The built-in questions still work.' });
      return;
    }
    setStatus({ loading: true, ok: null, message: `Testing the connection with ${gemini.model}...` });
    try {
      const { text, modelUsed } = await gemini.testKey(key);
      setStatus({ loading: false, ok: true, message: `Connected (${modelUsed}): "${text.slice(0, 60)}"` });
    } catch (err) {
      setStatus({ loading: false, ok: false, message: err.message || 'Key validation failed.' });
    }
  };

  const clear = () => {
    gemini.clearKey();
    setInput('');
    setStatus({ loading: false, ok: null, message: 'Key removed from this browser.' });
  };

  const tone = status.ok === true ? 'success' : status.ok === false ? 'error' : 'info';

  return (
    <Drawer
      open={open}
      onClose={onClose}
      title="Gemini key"
      description="Saved only in this browser."
      footer={
        <>
          Get a free key at{' '}
          <a href={KEY_PAGE} target="_blank" rel="noopener noreferrer" className="u-link font-semibold text-ink">
            aistudio.google.com/apikey
          </a>
          . The key only leaves this device when the app calls Google's Gemini API.
        </>
      }
    >
      <div className="space-y-6">
        <p className="max-w-[60ch]">
          Every question in the app works without a key. The key is only used for Ask AI why, Analyze with AI, custom tests written by Gemini,
          and Ask Gemini for new questions.
        </p>

        <div>
          <FieldLabel htmlFor="gemini-key">Paste Google AI Studio key</FieldLabel>
          <div className="flex gap-2">
            <input
              id="gemini-key"
              data-autofocus
              type={show ? 'text' : 'password'}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              autoComplete="off"
              spellCheck={false}
              placeholder="Starts with AQ or AIza"
              className={`${inputClass} min-w-0 flex-1`}
            />
            <Button onClick={() => setShow((s) => !s)} className="shrink-0">
              {show ? 'Hide' : 'Show'}
            </Button>
          </div>
        </div>

        <div>
          <FieldLabel htmlFor="gemini-model">Gemini model</FieldLabel>
          <select id="gemini-model" value={gemini.model} onChange={(e) => gemini.setModel(e.target.value)} className={inputClass}>
            {GEMINI_MODELS.map((m) => (
              <option key={m.id} value={m.id}>
                {m.shortLabel} ({m.description.toLowerCase()})
              </option>
            ))}
          </select>
          <p className="mt-1.5 t-small text-ink-muted">If this model is busy or unavailable, the app tries the next one.</p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button variant="primary" onClick={saveAndTest} disabled={status.loading}>
            {status.loading ? 'Testing key...' : 'Save and test key'}
          </Button>
          {gemini.hasKey && <Button onClick={clear}>Remove key</Button>}
        </div>

        {status.message && <Notice tone={tone}>{status.message}</Notice>}
      </div>
    </Drawer>
  );
}
