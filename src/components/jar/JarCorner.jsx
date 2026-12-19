import { useEffect, useState } from 'react';
import { useUi } from '../../hooks/useSettings.js';
import { allowsRichMotion, hasWebGL } from '../../lib/capabilities.js';
import { CornerStats } from '../Tally.jsx';
import { JarStage } from './JarStage.jsx';

/* The jar's own column to the right of the question needs this much room beside it. */
const RAIL_MAX = 272;
const RAIL_MIN = 208;
const RAIL_GAP = 24; // from the question panel
const RAIL_EDGE = 24; // from the window's edge
const RAIL_MIN_HEIGHT = 600;

/**
 * Where the jar goes for this window: its own fixed column right of the question when the window
 * is wide and tall enough ("rail", with the visit's stats under it), else under the question
 * ("inline"). `columnPx` is the question panel's widest.
 */
function placement(columnPx) {
  const vw = window.innerWidth;
  const col = Math.min(columnPx, vw - 48);
  const free = (vw - col) / 2 - RAIL_GAP - RAIL_EDGE;
  if (free >= RAIL_MIN && window.innerHeight >= RAIL_MIN_HEIGHT) return { kind: 'rail', width: Math.min(RAIL_MAX, Math.floor(free)) };
  return { kind: 'inline', width: 0 };
}

/**
 * Practice's corner: the marble jar and this visit's stats. Where live 3D isn't allowed (reduced
 * motion, save-data, low power, no real GPU) it is the stats alone, as before the jar.
 */
export function JarCorner({ jar, columnPx, children }) {
  const { reduceMotion } = useUi();
  const [rich, setRich] = useState(() => allowsRichMotion(reduceMotion) && hasWebGL());
  const [place, setPlace] = useState(() => placement(columnPx));

  useEffect(() => {
    // Turning Reduce animations on or off in Settings.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRich(allowsRichMotion(reduceMotion) && hasWebGL());
  }, [reduceMotion]);

  useEffect(() => {
    const update = () => setPlace(placement(columnPx));
    update();
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, [columnPx]);

  if (!rich) return <CornerStats label="This visit">{children}</CornerStats>;

  if (place.kind === 'rail') {
    return (
      <aside aria-label="This visit" className="jar-rail t-small" style={{ '--rail-w': `${place.width}px` }}>
        <JarStage {...jar} />
        <div className="rounded-soft border border-line bg-surface px-4 py-3">{children}</div>
      </aside>
    );
  }
  return (
    <aside aria-label="This visit" className="jar-inline mx-auto mt-8 max-w-[46rem] border-t border-line pt-4 t-small">
      <JarStage {...jar} compact />
      <div className="min-w-0 self-center">{children}</div>
    </aside>
  );
}
