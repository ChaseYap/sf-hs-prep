// The Konami developer HUD exists in dev builds (`npm run dev`) and, in a production build,
// only when the page URL has ?dev=1. Without it the Konami code does nothing and its code
// is never downloaded.
export function devHudEnabled(search = typeof window === 'undefined' ? '' : window.location.search) {
  if (import.meta.env?.DEV) return true;
  return new URLSearchParams(search).get('dev') === '1';
}
