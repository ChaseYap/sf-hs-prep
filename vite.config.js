import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // Relative asset paths, so the built dist/ folder works from any web address
  // (a site root, a GitHub Pages subfolder, or a Netlify/Cloudflare preview link).
  base: './',
  // Only scan the real app entry; legacy/ is kept for reference and must not be bundled.
  optimizeDeps: { entries: ['index.html'] },
  build: {
    target: 'es2022',
    reportCompressedSize: true,
  },
});
