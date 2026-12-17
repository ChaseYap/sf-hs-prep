import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { brand } from './src/brand.ts';

/** Fills the brand's name, description and colors into index.html (see src/brand.ts). */
function brandHtml() {
  const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
  return {
    name: 'brand-html',
    transformIndexHtml: (html) =>
      html
        .replaceAll('__BRAND_NAME__', esc(brand.name))
        .replaceAll('__BRAND_DESCRIPTION__', esc(brand.description))
        .replaceAll('__THEME_LIGHT__', brand.themeColor.light)
        .replaceAll('__THEME_DARK__', brand.themeColor.dark),
  };
}

export default defineConfig({
  plugins: [react(), tailwindcss(), brandHtml()],
  // Relative asset paths, so the built dist/ folder works from any web address
  // (a site root, a GitHub Pages subfolder, or a Netlify/Cloudflare preview link).
  base: './',
  // Only scan the real app entry; legacy/ is kept for reference and must not be bundled.
  optimizeDeps: { entries: ['index.html'] },
  build: {
    target: 'es2022',
    reportCompressedSize: true,
    // The 3D hero's physics engine ships its WebAssembly inside one large chunk. It loads only
    // after Home's first screen, on devices that get the 3D hero, so its size is expected.
    chunkSizeWarningLimit: 2600,
  },
});
