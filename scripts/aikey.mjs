// The AI buttons, with Google's Gemini API replaced by canned replies inside the test browser.
// Nothing reaches Google: every request to generativelanguage.googleapis.com is answered (or
// held) by the routes below, and the only key used is a made-up one.
//
//   node scripts/aikey.mjs                      (default http://localhost:5173/)
//   AIKEY_URL=http://localhost:4173/ node scripts/aikey.mjs
//
// Checks: with no key every AI button opens the key drawer at once and sends nothing; a refused
// key opens the drawer with Google's reason; a busy or stalled model hands over to the next one;
// when every model is busy the button says so within seconds.
import { chromium } from 'playwright-core';

const URL = process.env.AIKEY_URL || 'http://localhost:5173/';
const FAKE_KEY = 'AIzaFAKE_test_key_for_local_checks_only';
const GEMINI = 'https://generativelanguage.googleapis.com/**';

const checks = [];
const check = (name, ok, detail = '') => checks.push({ name, ok: Boolean(ok), detail });

const sse = (text) => `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text }], role: 'model' } }] })}\r\n\r\n` +
  `data: ${JSON.stringify({ candidates: [{ content: { parts: [{ text: '' }], role: 'model' }, finishReason: 'STOP' }] })}\r\n\r\n`;
const busy = { status: 503, contentType: 'application/json', body: JSON.stringify({ error: { code: 503, message: 'This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.', status: 'UNAVAILABLE' } }) };
const refused = { status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'API key not valid. Please pass a valid API key.', status: 'INVALID_ARGUMENT', details: [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason: 'API_KEY_INVALID' }] } }) };

const browser = await chromium.launch({ channel: 'msedge', headless: true });

/** A fresh browser profile, optionally with the fake key saved, and Gemini answered by `reply`. */
async function open({ key, reply }) {
  const context = await browser.newContext({ viewport: { width: 1366, height: 860 } });
  if (key) await context.addInitScript((k) => localStorage.setItem('sfprep_gemini_key', k), key);
  const requests = [];
  await context.route(GEMINI, async (route) => {
    const url = route.request().url();
    requests.push(url.replace(/^.*models\//, '').replace(/\?.*$/, ''));
    await reply(route, url);
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(URL);
  await page.getByRole('navigation', { name: 'Study mode' }).waitFor();
  return { context, page, requests, errors };
}

const nav = async (page, name) => {
  const b = page.getByRole('navigation', { name: 'Study mode' }).getByRole('button', { name, exact: true });
  await b.click();
  await page.waitForFunction((n) => [...document.querySelectorAll('nav button')].some((x) => x.textContent.trim() === n && x.getAttribute('aria-current') === 'page'), name);
};

/** Practice: answer the first question, then press Ask AI why. Returns ms until `until` shows. */
async function askWhy(page, until) {
  await nav(page, 'Practice');
  await page.keyboard.press('a');
  const btn = page.getByRole('button', { name: /^Ask AI why/ });
  await btn.waitFor();
  const t0 = Date.now();
  await btn.click();
  await until();
  return Date.now() - t0;
}
const drawerShown = (page) => page.getByRole('dialog', { name: 'Gemini key' }).waitFor({ timeout: 4000 });

// 1. No key: every AI button opens the drawer straight away, and nothing is sent.
{
  const { context, page, requests, errors } = await open({ reply: (route) => route.abort() });
  const ms = await askWhy(page, () => drawerShown(page));
  check('no key: Ask AI why opens the key drawer', ms < 1500, `${ms} ms`);
  const link = page.getByRole('link', { name: 'aistudio.google.com/apikey' });
  check('no key: the drawer links to Google\'s API key page', (await link.getAttribute('href')) === 'https://aistudio.google.com/apikey' && (await link.getAttribute('target')) === '_blank');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await nav(page, 'Custom test');
  await page.locator('input[name="custom-source"][value="AI"]').check();
  await page.getByRole('button', { name: 'Add a Gemini key to write a test' }).click();
  await drawerShown(page);
  check('no key: a Gemini custom test opens the key drawer', true);
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'detached' });

  await nav(page, 'Import');
  await page.getByRole('button', { name: 'Ask Gemini for new questions' }).click();
  await drawerShown(page);
  check('no key: Ask Gemini for new questions opens the key drawer', true);
  await page.keyboard.press('Escape');

  check('no key: nothing was sent to Google', requests.length === 0, requests.join(', '));
  check('no key: no page errors', errors.length === 0, errors.join(' | '));
  await context.close();
}

// 2. A key Google refuses: the drawer opens and says why, without trying the other models.
{
  const { context, page, requests } = await open({ key: FAKE_KEY, reply: (route) => route.fulfill(refused) });
  const ms = await askWhy(page, () => drawerShown(page));
  const said = await page.getByRole('dialog').innerText();
  check('refused key: Ask AI why opens the key drawer', ms < 2000, `${ms} ms`);
  check('refused key: the drawer says Google did not accept it', /did not accept this key/.test(said));
  check('refused key: only one request, no other models tried', requests.length === 1, requests.join(', '));
  await context.close();
}

// 3. The first model is busy (503): the next one answers.
{
  const { context, page, requests } = await open({
    key: FAKE_KEY,
    reply: (route, url) => (url.includes('gemini-3.8-flash') ? route.fulfill(busy) : route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse('Mocked tutor reply: a chronometer measures **time**.') })),
  });
  const ms = await askWhy(page, () => page.getByText('Mocked tutor reply').waitFor({ timeout: 8000 }));
  check('busy model: the backup answers', ms < 3000, `${ms} ms via ${requests.join(' then ')}`);
  check('busy model: the reply is streamed in with its formatting', (await page.locator('strong', { hasText: 'time' }).count()) > 0);
  check('busy model: no drawer for a busy model', (await page.getByRole('dialog').count()) === 0);
  check('busy model: the panel names the model that answered', (await page.getByText('Gemini tutor (gemini-3.5-flash-lite)').count()) === 1);
  await context.close();
}

// 4. The first model holds the request and never starts: the app moves on after a few seconds.
{
  const { context, page, requests } = await open({
    key: FAKE_KEY,
    reply: async (route, url) => {
      if (url.includes('gemini-3.8-flash')) {
        await new Promise((r) => setTimeout(r, 30000)); // a queued request; the page gives up first
        await route.fulfill(busy).catch(() => {});
        return;
      }
      await route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse('Mocked reply after a stalled model.') });
    },
  });
  const ms = await askWhy(page, () => page.getByText('Mocked reply after a stalled model.').waitFor({ timeout: 15000 }));
  check('stalled model: the next one answers after about 6 s', ms > 5000 && ms < 9000, `${ms} ms via ${requests.join(' then ')}`);
  await context.close();
}

// 5. Every model busy: a clear message within seconds, not an endless "Asking Gemini...".
{
  const { context, page, requests } = await open({ key: FAKE_KEY, reply: (route) => route.fulfill(busy) });
  const ms = await askWhy(page, () => page.getByText(/very busy right now/).waitFor({ timeout: 8000 }));
  check('all busy: says Gemini is busy, quickly', ms < 3000, `${ms} ms, ${requests.length} requests`);
  check('all busy: the button is usable again', await page.getByRole('button', { name: 'Ask AI why' }).isEnabled());
  check('all busy: no drawer (the key is fine)', (await page.getByRole('dialog').count()) === 0);
  await context.close();
}

// 6. A model that refuses the thinking setting (HTTP 400) is asked again without it.
{
  let first = true;
  const { context, page, requests } = await open({
    key: FAKE_KEY,
    reply: async (route) => {
      const body = route.request().postDataJSON();
      if (first && body.generationConfig.thinkingConfig) {
        first = false;
        return route.fulfill({ status: 400, contentType: 'application/json', body: JSON.stringify({ error: { code: 400, message: 'Request contains an invalid argument.', status: 'INVALID_ARGUMENT' } }) });
      }
      return route.fulfill({ status: 200, contentType: 'text/event-stream', body: sse(`Mocked reply, thinking setting ${body.generationConfig.thinkingConfig ? 'sent' : 'left out'}.`) });
    },
  });
  await askWhy(page, () => page.getByText(/Mocked reply, thinking setting/).waitFor({ timeout: 8000 }));
  check('refused setting: asked again without it, same model', (await page.getByText('thinking setting left out').count()) === 1 && requests.length === 2 && requests[0] === requests[1], requests.join(' then '));
  await context.close();
}

await browser.close();
let failed = 0;
for (const c of checks) {
  if (!c.ok) failed++;
  console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.detail ? `  (${c.detail})` : ''}`);
}
console.log(`${checks.length - failed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
