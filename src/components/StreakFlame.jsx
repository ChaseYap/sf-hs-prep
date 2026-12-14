// The practice streak flame. Each right answer in a row pops it and leaves it a little larger
// (up to 10 in a row). At 5, 10 and 25 it pops further and throws one ring of sparks, once.
// Transform and opacity only; with reduced motion it simply sits at its size.
import { useEffect, useRef, useState } from 'react';
import { Flame } from 'lucide-react';
import { m } from 'motion/react';
import { useUi } from '../hooks/useSettings.js';
import { motionReady } from './anim.jsx';

const STREAK_MILESTONES = [5, 10, 25];
const restScale = (streak) => 1 + Math.min(streak, 10) * 0.025;

function Sparks({ count, radius, onDone }) {
  return (
    <span aria-hidden="true" className="pointer-events-none absolute left-1/2 top-1/2">
      {Array.from({ length: count }, (_, i) => {
        const a = (i / count) * Math.PI * 2 - Math.PI / 2;
        return (
          <m.span
            key={i}
            className="absolute -left-[3px] -top-[3px] h-1.5 w-1.5 rounded-full bg-reward"
            initial={{ x: 0, y: 0, scale: 0.4, opacity: 1 }}
            animate={{ x: Math.cos(a) * radius, y: Math.sin(a) * radius, scale: [0.4, 1, 0.5], opacity: [1, 1, 0] }}
            transition={{ duration: 0.5, ease: [0.2, 0.8, 0.3, 1] }}
            onAnimationComplete={i === 0 ? onDone : undefined}
          />
        );
      })}
    </span>
  );
}

export function StreakFlame({ streak, size = 16 }) {
  const { reduceMotion } = useUi();
  const flameRef = useRef(null);
  const prev = useRef(streak);
  const [burst, setBurst] = useState(0);

  useEffect(() => {
    const grew = streak > prev.current;
    prev.current = streak;
    const el = flameRef.current;
    if (!el) return undefined;
    const rest = restScale(streak);
    const milestone = STREAK_MILESTONES.includes(streak);
    if (!grew || reduceMotion) {
      el.style.transform = `scale(${rest})`;
      return undefined;
    }
    if (milestone && motionReady()) setBurst(streak);
    // A springy pop on the compositor (Web Animations): up, a small overshoot back, settle.
    el.style.transform = `scale(${rest})`;
    const peak = rest * (milestone ? 1.45 : 1.18);
    const run = el.animate(
      [{ transform: `scale(${peak})` }, { transform: `scale(${rest * 0.96})`, offset: 0.65 }, { transform: `scale(${rest})` }],
      { duration: milestone ? 380 : 240, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' },
    );
    return () => run.cancel();
  }, [streak, reduceMotion]);

  if (streak <= 0) return null;
  return (
    <span className="relative inline-flex shrink-0" style={{ width: size, height: size }}>
      <span ref={flameRef} className="inline-flex" style={{ transform: `scale(${restScale(streak)})`, transformOrigin: '50% 80%' }}>
        <Flame aria-hidden="true" size={size} strokeWidth={1.75} style={{ fill: 'var(--reward)', stroke: 'var(--reward-edge)' }} />
      </span>
      {burst > 0 && !reduceMotion && <Sparks key={burst} count={burst >= 25 ? 12 : 8} radius={burst >= 10 ? 22 : 18} onDone={() => setBurst(0)} />}
      <span className="sr-only" role="status">
        {STREAK_MILESTONES.includes(streak) ? `${streak} in a row. Nice run.` : ''}
      </span>
    </span>
  );
}
