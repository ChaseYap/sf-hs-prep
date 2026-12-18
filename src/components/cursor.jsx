// The site-wide custom cursor (from interactive-3d-hero), for mouse and trackpad users only, never
// with reduced animations (App loads it after Home's load sequence).
//
// The dot tracks the pointer exactly; the ring follows on a spring (stiffness 400, damping 30,
// mass 0.5). Everything is driven by motion values and refs: moving the mouse never re-renders
// React. The mode comes from the nearest data-cursor attribute, by event delegation:
//   link  the ring grows (also any link, button, label or tab)
//   view  a filled disc with the text of data-cursor-label (the hero's "Push", "Start" on cards)
//   tag   the small ring, with the label hung below-right (naming a piece in the hero)
//   text  the ring shrinks over running text
//   field the system cursor comes back over text fields and selects
// An element whose label changes under a still pointer dispatches "cursor:refresh" on window.
//
// The ring is drawn at its largest size (the 90 px disc) and scaled down for every other mode: a
// browser that scales a small circle up shows a soft, blocky edge, while scaling one down stays sharp.
import { m, useMotionValue, useSpring, animate } from 'motion/react';
import { useEffect, useRef, useState } from 'react';
import { allowsRichMotion, hasFinePointer } from '../lib/capabilities.js';

const SPRING = { stiffness: 400, damping: 30, mass: 0.5 };
const FIELD = "input:not([type='checkbox']):not([type='radio']):not([type='range']), textarea, select, [contenteditable='true']";
const LINK = "a, button, summary, label, [role='button'], [role='tab'], [role='switch'], input[type='checkbox'], input[type='radio']";
const TEXT = 'p, li, h1, h2, h3, h4, blockquote, dd, dt, td, th, figcaption';
// Accent- and ink-filled targets: the ring and dot would vanish on them, so the cursor turns to
// their contrast color there.
const DARK = ".bg-accent, .bg-ink, [data-cursor-tone='light']";

/** Ring scale per mode, as a fraction of the full 90 px disc (36 px at rest). */
const RING = { idle: 0.4, link: 0.68, view: 1, tag: 0.4, text: 0.18, field: 0.4, hidden: 0.4 };

export default function Cursor() {
  const [on, setOn] = useState(false);
  const x = useMotionValue(-100);
  const y = useMotionValue(-100);
  const rx = useSpring(x, SPRING);
  const ry = useSpring(y, SPRING);
  const ringScale = useSpring(RING.idle, SPRING);
  const ringOpacity = useMotionValue(1);
  const fillOpacity = useMotionValue(0);
  const dotOpacity = useMotionValue(1);
  const labelOpacity = useMotionValue(0);
  const labelRef = useRef(null);
  const mode = useRef('idle');

  useEffect(() => {
    if (!hasFinePointer() || !allowsRichMotion()) return undefined;
    const root = document.documentElement;
    // Shown only after the first move, so it never sits at the corner before the pointer is known.
    let shown = false;
    const fade = { duration: 0.18, ease: [0.22, 1, 0.36, 1] };

    const setMode = (next, label) => {
      if (next === mode.current && next !== 'view' && next !== 'tag') return;
      mode.current = next;
      root.dataset.cursorMode = next;
      ringScale.set(RING[next]);
      animate(fillOpacity, next === 'view' ? 1 : 0, fade);
      animate(labelOpacity, next === 'view' || next === 'tag' ? 1 : 0, fade);
      animate(ringOpacity, next === 'field' || next === 'hidden' ? 0 : 1, fade);
      animate(dotOpacity, next === 'field' || next === 'hidden' || next === 'view' ? 0 : 1, fade);
      if (labelRef.current && label) labelRef.current.textContent = label;
    };

    const resolve = (target) => {
      if (target instanceof Element && target.closest(DARK)) root.dataset.cursorTone = 'light';
      else delete root.dataset.cursorTone;
      if (!(target instanceof Element)) return setMode('idle');
      if (target.closest(FIELD)) return setMode('field');
      const tagged = target.closest('[data-cursor]');
      if (tagged && !tagged.matches(':disabled')) {
        const kind = tagged.dataset.cursor;
        if (kind === 'view') return setMode('view', tagged.dataset.cursorLabel || 'View');
        if (kind === 'tag') return setMode('tag', tagged.dataset.cursorLabel || '');
        if (kind === 'link') return setMode('link');
        if (kind === 'text') return setMode('text');
        if (kind === 'hide') return setMode('hidden');
      }
      const link = target.closest(LINK);
      if (link) return setMode(link.matches(':disabled') ? 'idle' : 'link');
      if (target.closest(TEXT)) return setMode('text');
      return setMode('idle');
    };

    const onMove = (e) => {
      if (e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      x.set(e.clientX);
      y.set(e.clientY);
      if (!shown) {
        shown = true;
        rx.jump(e.clientX);
        ry.jump(e.clientY);
        root.dataset.cursor = 'on';
        setOn(true);
      }
    };
    let last = null;
    const onOver = (e) => {
      last = e.target;
      resolve(e.target);
    };
    const onRefresh = () => resolve(last);
    const onLeave = (e) => {
      if (!e.relatedTarget) setMode('hidden');
    };
    const onDown = () => ringScale.set(ringScale.get() * 0.85);
    const onUp = (e) => {
      mode.current = 'hidden'; // force re-apply
      resolve(e.target);
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerover', onOver, { passive: true });
    document.addEventListener('pointerout', onLeave, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('pointerup', onUp, { passive: true });
    window.addEventListener('cursor:refresh', onRefresh);
    return () => {
      delete root.dataset.cursor;
      delete root.dataset.cursorTone;
      delete root.dataset.cursorMode;
      window.removeEventListener('cursor:refresh', onRefresh);
      window.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onLeave);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('pointerup', onUp);
    };
  }, [x, y, rx, ry, ringScale, ringOpacity, fillOpacity, dotOpacity, labelOpacity]);

  if (!on) return null;

  return (
    <div className="cursor-root" aria-hidden="true">
      <m.div className="cursor-ring" style={{ x: rx, y: ry, opacity: ringOpacity }}>
        <m.div className="cursor-ring-circle" style={{ scale: ringScale }} />
        <m.div className="cursor-ring-circle" style={{ scale: ringScale, opacity: fillOpacity, background: 'var(--text)' }} />
        <m.span ref={labelRef} className="cursor-label" style={{ opacity: labelOpacity }}>
          View
        </m.span>
      </m.div>
      <m.div className="cursor-dot" style={{ x, y, opacity: dotOpacity }} />
    </div>
  );
}
