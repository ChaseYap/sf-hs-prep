// Which screen each piece on the hero's desk opens, and the names the cursor tag, the tap chip and
// the key under the stage use. No three.js here, so Home loads it for free.

/**
 * @typedef {{ mode: string, kinds: import('./deskObjects.js').Kind[], pieces: string }} DeskLink
 * `mode` is App's screen id; its label comes from the nav (modeLabel), so the key always says
 * what the tab says (the EXAM tab is "Full test" on HSPT and "Adaptive" on Lowell Star).
 */
export const DESK = [
  { mode: 'INFINITE', kinds: ['pencil', 'eraser'], pieces: 'pencils and erasers' },
  { mode: 'SPRINT', kinds: ['timer'], pieces: 'sand timer' },
  { mode: 'CUSTOM', kinds: ['card'], pieces: 'index cards' },
  { mode: 'EXAM', kinds: ['book', 'sheet'], pieces: 'workbook and answer sheet' },
  { mode: 'DASHBOARD', kinds: ['chart'], pieces: 'bar chart' },
];

/** One piece's name, for the chip a tap shows. */
export const PIECE = {
  pencil: 'Pencil',
  eraser: 'Eraser',
  timer: 'Sand timer',
  card: 'Index card',
  sheet: 'Answer sheet',
  book: 'Workbook',
  chart: 'Bar chart',
};

export function linkOfKind(kind) {
  const e = DESK.find((d) => d.kinds.includes(kind));
  if (!e) throw new Error(`deskLinks: no screen for ${kind}`);
  return e;
}
