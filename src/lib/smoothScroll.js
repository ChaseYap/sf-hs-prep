// Lenis smooth wheel scrolling, loaded only by the screens that use it (Home, results).
import Lenis from 'lenis';
import 'lenis/dist/lenis.css';

/**
 * Smooths mouse-wheel and trackpad scrolling of the page over about 1.1 s. Nothing else changes:
 * - touch scrolling stays native (syncTouch off), with no snapping and no scroll hijacking;
 * - keyboard scrolling, find-in-page and anchor jumps are native scrolls that Lenis follows;
 * - Ctrl + wheel still zooms (Lenis ignores it);
 * - wheel events inside drawers, menus and anything marked data-lenis-prevent scroll natively.
 * Lenis's own frame loop (autoRaf) runs only while a scroll is animating.
 */
export function createSmoothScroll() {
  return new Lenis({
    duration: 1.1,
    smoothWheel: true,
    syncTouch: false,
    autoRaf: true,
    anchors: false,
    prevent: (node) => node.getAttribute?.('role') === 'dialog',
  });
}
