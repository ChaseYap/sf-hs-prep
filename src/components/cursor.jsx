// The custom cursor (mouse and trackpad only, never with reduced animations; App decides).
// A small dot sits exactly on the pointer; a ring follows it on a spring (stiffness 400,
// damping 30). Both are moved by motion values written straight to the DOM, never React state.
// Over links and buttons the ring grows; over anything marked data-cursor="Label" it fills with
// the accent and shows that word; over running text it shrinks; over text fields and selects it
// hides and the system cursor shows. The system cursor is hidden (index.css, html[data-custom-cursor])
// only after this cursor has drawn at the pointer, and comes back the moment it is removed.
import { useEffect, useRef } from 'react';
import { useMotionValue, useSpring } from 'motion/react';

const FIELD = 'input:not([type="checkbox"]):not([type="radio"]):not([type="range"]), textarea, select, [contenteditable="true"]';
const ACTION = 'a[href], button, [role="button"], [role="switch"], [role="tab"], label, summary, input[type="checkbox"], input[type="radio"]';
const TEXT = 'p, h1, h2, h3, h4, li, dd, td, th, blockquote, figcaption';

function stateFor(target) {
  if (!(target instanceof Element)) return { state: 'default' };
  if (target.closest(FIELD)) return { state: 'hidden' };
  const labelled = target.closest('body [data-cursor]');
  if (labelled && !labelled.matches(':disabled')) return { state: 'label', text: labelled.getAttribute('data-cursor') };
  const action = target.closest(ACTION);
  if (action) return { state: action.matches(':disabled') ? 'default' : 'link' };
  if (target.closest(TEXT)) return { state: 'text' };
  return { state: 'default' };
}

export default function Cursor() {
  const root = useRef(null);
  const dot = useRef(null);
  const ring = useRef(null);
  const label = useRef(null);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const rx = useSpring(x, { stiffness: 400, damping: 30 });
  const ry = useSpring(y, { stiffness: 400, damping: 30 });

  useEffect(() => {
    const html = document.documentElement;
    const el = root.current;
    const writeRing = () => {
      ring.current.style.transform = `translate3d(${rx.get()}px, ${ry.get()}px, 0)`;
    };
    const offX = rx.on('change', writeRing);
    const offY = ry.on('change', writeRing);
    let current = '';
    const setState = ({ state, text }) => {
      const key = `${state}|${text || ''}`;
      if (key === current) return;
      current = key;
      el.dataset.state = state;
      if (state === 'label') label.current.textContent = text;
    };
    const onMove = (e) => {
      if (e.pointerType !== 'mouse') return;
      dot.current.style.transform = `translate3d(${e.clientX}px, ${e.clientY}px, 0)`;
      if (!('customCursor' in html.dataset)) {
        // First sighting: jump the ring there, then hide the system cursor.
        x.jump(e.clientX);
        y.jump(e.clientY);
        rx.jump(e.clientX);
        ry.jump(e.clientY);
        writeRing();
        html.dataset.customCursor = '';
      }
      x.set(e.clientX);
      y.set(e.clientY);
      if (current === '' || current.startsWith('away')) setState(stateFor(e.target));
    };
    // Hover states wait for the first move: until then the ring has never been placed.
    const onOver = (e) => {
      if (e.pointerType === 'mouse' && 'customCursor' in html.dataset) setState(stateFor(e.target));
    };
    const onOut = (e) => {
      if (!e.relatedTarget) setState({ state: 'away' });
    };
    const onDown = () => (el.dataset.pressed = '');
    const onUp = () => delete el.dataset.pressed;
    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerout', onOut, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('blur', onOut);
    return () => {
      offX();
      offY();
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('blur', onOut);
      delete html.dataset.customCursor;
    };
  }, [x, y, rx, ry]);

  return (
    <div ref={root} className="cursor" data-state="away" aria-hidden="true">
      <div ref={ring} className="cursor-ring">
        <div className="cursor-ring-shape" />
        <div ref={label} className="cursor-label" />
      </div>
      <div ref={dot} className="cursor-dot" />
    </div>
  );
}
