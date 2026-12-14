// Home's load sequence (the first Home of a visit) is the one moment the app moves as it opens.
// Background work that would compete with it for the main thread on a slow Chromebook (loading
// Motion's and Lenis's code, setting up the jar's physics) waits for `afterIntro`. It resolves
// when the sequence has played, at once when there is none, and after 3 s at the latest.
let done;
export const afterIntro = new Promise((resolve) => {
  done = resolve;
});
setTimeout(() => done(), 3000);

/** Home calls this when its load sequence has finished, been cut short, or isn't playing. */
export const finishIntro = () => done();
