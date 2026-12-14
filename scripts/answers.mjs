// Answering for real in the test scripts (smoke, screens, fps). Practice reveals each right answer
// after a guess, so a test page can learn them all and then take a sprint with a chosen score.
// It runs in the test browser only and never touches a real profile.

const answerKey = () => {
  const opts = [...document.querySelectorAll('main [data-option]')];
  return `${document.querySelector('main h2.t-question')?.textContent}|${opts.map((b) => b.querySelector('.flex-1')?.textContent).join('|')}`;
};

/** On the practice screen: answers every question once (A), noting which option was right. */
export function learnAnswers(page) {
  return page.evaluate(async (keySrc) => {
    const key = new Function(`return (${keySrc})()`);
    const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const press = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
    document.activeElement?.blur();
    const total = Number(document.querySelector('main').innerText.match(/Question \d+ of (\d+)/)[1]);
    const map = {};
    for (let i = 0; i < total; i++) {
      const k = key();
      press('a');
      await frame();
      map[k] = [...document.querySelectorAll('main [data-option]')].findIndex((b) => /Correct$/.test(b.textContent.trim()));
      press('Enter');
      await frame();
    }
    window.__answers = map;
    return Object.keys(map).length;
  }, answerKey.toString());
}

/** In a running 30-question sprint: the first `right` answered correctly, the rest wrong. Returns unknown questions. */
export function answerSprint(page, right) {
  return page.evaluate(
    async ([keySrc, want]) => {
      const key = new Function(`return (${keySrc})()`);
      const frame = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      const press = (k) => document.body.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true }));
      document.activeElement?.blur();
      let miss = 0;
      for (let i = 0; i < 30; i++) {
        const c = window.__answers[key()];
        if (c === undefined || c < 0) miss++;
        press('abcd'[i < want ? Math.max(0, c ?? 0) : ((c ?? 0) + 1) % 4]);
        await frame();
        press('Enter');
        await frame();
      }
      return miss;
    },
    [answerKey.toString(), right],
  );
}
