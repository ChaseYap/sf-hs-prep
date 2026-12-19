// What the dev HUD and the marble jar share, for testing: a test offset added to the real count
// of right answers (never saved, never touches progress), requests to turn the jar over, to put
// its cap on or take it off, and to run a stir test, the subjects of test marbles (testLog: one
// letter per test marble, in order; missing ones cycle), a forced quality tier (null: automatic),
// a scene reload counter, and a live readout the jar's scene writes a few times a second. Production pages without ?dev=1
// never set any of it, so the jar always shows the real count there.
import { useSyncExternalStore } from 'react';
import { CAPACITY } from './jarShape.js';

let state = { offset: 0, testLog: '', turnSeq: 0, lidSeq: 0, lidWant: null, stirSeq: 0, tierWant: null, reloadSeq: 0, info: null };
const listeners = new Set();

export const jarStore = {
  get: () => state,
  set(patch) {
    state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
    listeners.forEach((fn) => fn());
  },
  subscribe(fn) {
    listeners.add(fn);
    return () => listeners.delete(fn);
  },
};

export const useJarStore = (pick) => useSyncExternalStore(jarStore.subscribe, () => pick(jarStore.get()));

/** Marbles in the current jar for a total: 0 at the start, then 1 to CAPACITY (a full jar stays full until the next one). */
export const inJar = (total) => (total <= 0 ? 0 : ((total - 1) % CAPACITY) + 1);
/** Which jar the total is on, from 1. */
export const jarNumber = (total) => (total <= 0 ? 1 : Math.ceil(total / CAPACITY));
/** Jars filled to the top so far. */
export const jarsFilled = (total) => Math.floor(Math.max(0, total) / CAPACITY);
