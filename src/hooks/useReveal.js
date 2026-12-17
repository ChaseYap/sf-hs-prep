import { useCallback, useEffect, useRef } from 'react';
import { useUi } from './useSettings.js';

/**
 * Once-only scroll reveal. Returns a ref callback: an element below the screen rises in (16 px,
 * fade, 450 ms) the first time it comes into view, and never animates again. Elements already on
 * screen, and everything with reduced animations, simply show. Content is hidden only after the
 * observer is watching it, so nothing can stay invisible.
 */
export function useReveal() {
  const { reduceMotion } = useUi();
  const io = useRef(null);
  useEffect(() => () => io.current?.disconnect(), []);
  return useCallback(
    (el) => {
      if (!el || reduceMotion || typeof IntersectionObserver === 'undefined') return;
      if (el.getBoundingClientRect().top < window.innerHeight) return; // already in view
      io.current ??= new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            e.target.dataset.reveal = 'in';
            io.current.unobserve(e.target);
          }
        },
        { rootMargin: '0px 0px -8% 0px' },
      );
      el.dataset.reveal = 'armed';
      io.current.observe(el);
    },
    [reduceMotion],
  );
}
