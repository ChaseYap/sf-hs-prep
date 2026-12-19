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
    // three.js, React Three Fiber and the Rapier physics engine (its WebAssembly inlined) in one
    // named chunk, shared by Home's desk and Practice's marble jar. It loads only after the page's
    // first screen, on devices that get live 3D, so its size is expected. The tests look for
    // "rapier" in its name to tell whether any 3D code was downloaded.
    chunkSizeWarningLimit: 3300,
    rolldownOptions: {
      output: {
        // Name only (the splitting is the bundler's own): the chunk holding Rapier is three-rapier.
        chunkFileNames: (chunk) =>
          chunk.moduleIds.some((id) => id.includes('@dimforge')) ? 'assets/three-rapier-[hash].js' : 'assets/[name]-[hash].js',
      },
    },
  },
});
