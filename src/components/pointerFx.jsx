// Pointer effects for mouse and trackpad. Touch screens, and reduced animations, get none of
// them. Every effect writes transforms straight to the element (refs and motion values), so the
// pointer never causes a React re-render. The custom cursor itself is in cursor.jsx.
import { useEffect, useRef } from 'react';
import { useMotionValue, useSpring } from 'motion/react';
import { animate } from 'motion/mini';
import { useUi } from '../hooks/useSettings.js';

const FINE = '(hover: hover) and (pointer: fine)';
/** A mouse or trackpad that can hover. */
export const finePointer = () => typeof window !== 'undefined' && Boolean(window.matchMedia?.(FINE).matches);

/**
 * A card with a soft light that follows the pointer inside it (and a 2 px lift on hover, in CSS:
 * .card-light). `as` picks the element, usually a button.
 */
export function CardLight({ as: Tag = 'div', className = '', children, onPointerEnter, onPointerMove, ...props }) {
  const glow = useRef(null);
  const rect = useRef(null);
  const { reduceMotion } = useUi();
  const on = (e) => !reduceMotion && e.pointerType === 'mouse';
  return (
    <Tag
      {...props}
      className={`card-light ${className}`}
      onPointerEnter={(e) => {
        onPointerEnter?.(e);
        if (on(e)) rect.current = e.currentTarget.getBoundingClientRect();
      }}
      onPointerMove={(e) => {
        onPointerMove?.(e);
        if (!on(e) || !glow.current) return;
        const r = (rect.current ??= e.currentTarget.getBoundingClientRect());
        glow.current.style.transform = `translate3d(${e.clientX - r.left}px, ${e.clientY - r.top}px, 0)`;
      }}
    >
      <span ref={glow} aria-hidden="true" className="card-glow" />
      {children}
    </Tag>
  );
}

const MAGNET_RANGE = 80; // px from the button's edge
const MAGNET_PULL = 0.22; // share of the distance to the pointer
const MAGNET_MAX = 8; // px

/**
 * Magnetic primary button: within 80 px it leans toward the pointer (at most 8 px) on a spring
 * (stiffness 400, damping 30), and settles back when the pointer leaves. Uses the CSS `translate`
 * property, so the press scale (`scale`) and layout are untouched.
 */
export function useMagnetic(ref, enabled = true) {
  const { reduceMotion } = useUi();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 400, damping: 30 });
  const sy = useSpring(y, { stiffness: 400, damping: 30 });
  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled || reduceMotion || !finePointer()) return undefined;
    const write = () => {
      el.style.translate = `${sx.get().toFixed(2)}px ${sy.get().toFixed(2)}px`;
    };
    const offX = sx.on('change', write);
    const offY = sy.on('change', write);
    let raf = 0;
    let last = null;
    const update = () => {
      raf = 0;
      if (!last || el.disabled || !el.isConnected) return;
      const r = el.getBoundingClientRect();
      // The box without the lean already applied.
      const left = r.left - sx.get();
      const top = r.top - sy.get();
      const cx = left + r.width / 2;
      const cy = top + r.height / 2;
      const dx = Math.max(left - last.x, 0, last.x - (left + r.width));
      const dy = Math.max(top - last.y, 0, last.y - (top + r.height));
      if (Math.hypot(dx, dy) > MAGNET_RANGE) {
        x.set(0);
        y.set(0);
        return;
      }
      const clamp = (v) => Math.max(-MAGNET_MAX, Math.min(MAGNET_MAX, v));
      x.set(clamp((last.x - cx) * MAGNET_PULL));
      y.set(clamp((last.y - cy) * MAGNET_PULL));
    };
    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      last = { x: e.clientX, y: e.clientY };
      raf ||= requestAnimationFrame(update);
    };
    const onLeave = () => {
      last = null;
      x.set(0);
      y.set(0);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    document.documentElement.addEventListener('pointerleave', onLeave);
    return () => {
      offX();
      offY();
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      document.documentElement.removeEventListener('pointerleave', onLeave);
      el.style.translate = '';
    };
  }, [ref, enabled, reduceMotion, x, y, sx, sy]);
}

/**
 * Screen change in a browser without the View Transitions API: the new screen fades in with an
 * 8 px rise (Motion's small WAAPI animate, about 2 kB).
 */
export function pageEnter(el) {
  if (!el) return;
  animate(el, { opacity: [0, 1], transform: ['translateY(8px)', 'none'] }, { duration: 0.3, ease: [0.22, 1, 0.36, 1] });
}
