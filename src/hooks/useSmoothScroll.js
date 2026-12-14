import { useEffect } from 'react';
import { useUi } from './useSettings.js';
import { afterIntro } from '../lib/introGate.js';

/**
 * Lenis smooth scrolling while the calling screen is mounted (Home, results), never with
 * reduced animations. Lenis loads when the browser is idle (after Home's load sequence), and is
 * destroyed when she leaves the screen or turns animations down, so practice, tests and drawers
 * keep native scrolling.
 */
export function useSmoothScroll() {
  const { reduceMotion } = useUi();
  useEffect(() => {
    if (reduceMotion) return undefined;
    let lenis = null;
    let cancelled = false;
    let idle = null;
    const start = () =>
      import('../lib/smoothScroll.js')
        .then(({ createSmoothScroll }) => {
          if (cancelled) return;
          lenis = createSmoothScroll();
          document.documentElement.dataset.smoothScroll = 'on'; // for the test scripts
        })
        .catch(() => {}); // native scrolling is fine
    afterIntro.then(() => {
      if (cancelled) return;
      idle = 'requestIdleCallback' in window ? requestIdleCallback(start, { timeout: 1500 }) : setTimeout(start, 400);
    });
    return () => {
      cancelled = true;
      if (idle !== null) ('cancelIdleCallback' in window ? cancelIdleCallback : clearTimeout)(idle);
      lenis?.destroy();
      delete document.documentElement.dataset.smoothScroll;
    };
  }, [reduceMotion]);
}
