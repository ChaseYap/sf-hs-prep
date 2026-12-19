/** CSS colors (the tokens are OKLCH) as sRGB hex, through a 1 px canvas: three.js can't parse oklch. */
export function cssToHex(value, fallback) {
  try {
    const c = document.createElement('canvas');
    c.width = c.height = 1;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.fillStyle = fallback;
    ctx.fillStyle = value || fallback;
    ctx.fillRect(0, 0, 1, 1);
    const [r, g, b] = ctx.getImageData(0, 0, 1, 1).data;
    return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
  } catch {
    return fallback;
  }
}

/** A token from the page's styles (styles/tokens.css) as sRGB hex. */
export function tokenHex(name, fallback) {
  return cssToHex(getComputedStyle(document.documentElement).getPropertyValue(name).trim(), fallback);
}
