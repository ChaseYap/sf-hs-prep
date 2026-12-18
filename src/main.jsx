import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// Self-hosted variable fonts (latin subset is the only one downloaded for English text).
// Bricolage Grotesque: weight + optical-size axes (opsz.css), so the big display sizes get the display cut.
import '@fontsource-variable/bricolage-grotesque/opsz.css';
import '@fontsource-variable/atkinson-hyperlegible-next/wght.css';
import './index.css';
import App from './App.jsx';

// The first screen is drawn in the app's own fonts. Their files are preloaded with the page
// (index.html), so this usually waits a few ms; it never waits more than 400 ms. Without it the
// fonts swap in just after the first frame, and the re-layout lands in Home's load sequence.
const fontsIn = document.fonts
  ? Promise.all([
      document.fonts.load('1em "Atkinson Hyperlegible Next Variable"'),
      document.fonts.load('1em "Bricolage Grotesque Variable"'),
    ]).catch(() => {})
  : Promise.resolve();
Promise.race([fontsIn, new Promise((r) => setTimeout(r, 400))]).then(() =>
  createRoot(document.getElementById('root')).render(
    <StrictMode>
      <App />
    </StrictMode>,
  ),
);
