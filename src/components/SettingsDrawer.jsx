import { GOAL_OPTIONS } from '../lib/progress.js';
import { useUi } from '../hooks/useSettings.js';
import { Drawer } from './Drawer.jsx';
import { Button, Segmented, inputBase } from './ui.jsx';

function Group({ title, hint, children }) {
  return (
    <fieldset className="border-b border-line pb-6 last:border-b-0">
      <legend className="t-heading">{title}</legend>
      {hint && <p className="mt-1 t-small text-ink-muted">{hint}</p>}
      <div className="mt-3">{children}</div>
    </fieldset>
  );
}

/**
 * "Reduce animations": a switch for the setting in effect. Flipping it saves her choice, which
 * always wins; until then it follows the device (OS setting, or a low-end device).
 */
function ReduceAnimations({ motion }) {
  const { isTablet } = useUi();
  const { reduce, choice, autoReason, setChoice } = motion;
  const why =
    choice === 'auto'
      ? autoReason
        ? `On, because ${autoReason}.`
        : 'Off on this device.'
      : `${reduce ? 'On' : 'Off'} (your choice).`;
  return (
    <div>
      <label className={`flex cursor-pointer items-center justify-between gap-4 ${isTablet ? 'min-h-11' : 'min-h-9'}`}>
        <span className="font-semibold">Reduce animations</span>
        <input
          type="checkbox"
          role="switch"
          checked={reduce}
          onChange={(e) => setChoice(e.target.checked ? 'on' : 'off')}
          className="switch"
        />
      </label>
      <p className="mt-1 t-small text-ink-muted">
        {why}{' '}
        {choice !== 'auto' && (
          <button type="button" onClick={() => setChoice('auto')} className="font-semibold text-primary underline-offset-4 hover:underline">
            Use the device setting
          </button>
        )}
      </p>
    </div>
  );
}

/** Theme, layout, animations, daily goal and a way to the Gemini key. Everything is saved in this browser. */
export function SettingsDrawer({ open, onClose, theme, motion, layout, goal, onGoal, hasKey, onOpenKey }) {
  return (
    <Drawer open={open} onClose={onClose} title="Settings" description="Saved in this browser.">
      <div className="space-y-6">
        <Group title="Theme">
          <Segmented label="Theme" value={theme.dark ? 'dark' : 'light'} options={[['light', 'Light'], ['dark', 'Dark']]} onChange={(v) => theme.setDark(v === 'dark')} />
        </Group>

        <Group title="Animations" hint="With reduced animations, answers and screens change at once instead of moving, the jar stays still and pages scroll normally.">
          <ReduceAnimations motion={motion} />
        </Group>

        <Group title="Layout" hint="Tablet gives bigger buttons, swipe left for the next question, and puts passages beside the question.">
          <Segmented label="Layout" value={layout.layout} options={[['COMPUTER', 'Chromebook'], ['IPAD', 'Tablet']]} onChange={layout.setLayout} />
        </Group>

        <Group title="Daily goal" hint="Questions answered in any mode count toward it.">
          <label htmlFor="goal" className="sr-only">
            Questions a day
          </label>
          <select id="goal" className={`${inputBase} py-2 text-base`} value={goal} onChange={(e) => onGoal(Number(e.target.value))}>
            {GOAL_OPTIONS.map((n) => (
              <option key={n} value={n}>
                {n} questions a day
              </option>
            ))}
          </select>
        </Group>

        <Group title="Gemini key" hint={hasKey ? 'Saved in this browser.' : 'Not added. Everything except the AI buttons works without it.'}>
          <Button onClick={onOpenKey}>{hasKey ? 'Change Gemini key' : 'Add Gemini key'}</Button>
        </Group>
      </div>
    </Drawer>
  );
}
