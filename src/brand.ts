// The brand, in one place. To change it, edit this file (name, words, links) and
// src/styles/tokens.css (palette and fonts). Nothing else names the brand: the page
// title and meta tags in index.html are filled in from here at build time (vite.config.js).

export const brand = {
  /** Shown as the wordmark, set in the display face. No logo graphic. */
  name: 'Ninth',
  /** One line under the wordmark in the footer. */
  tagline: 'Get ready for ninth grade, one right answer at a time.',
  /** For the page's meta description and share text. */
  description: 'Free practice for the HSPT and the Lowell Star tests, with a marble jar that fills up with every right answer.',
  /**
   * How the app talks. Calm, direct and specific: second person, plain verbs, short sentences.
   * It encourages with what she did ("18 of 30 questions today"), never with hype or invented
   * numbers, and it never apologises in errors: it says what happened and what to do.
   */
  voice: 'Calm, direct, specific.',
  /** Browser UI color (address bar on phones), matching --bg in tokens.css. */
  themeColor: { light: '#EEF0F3', dark: '#0D0F12' },
  /**
   * source is shown in the footer. home is the published site's address: fill it in once the
   * site is on Netlify again (it isn't shown anywhere while empty).
   */
  links: {
    home: '',
    source: 'https://github.com/ChaseYap/sf-hs-prep',
  },
} as const;

export type Brand = typeof brand;
