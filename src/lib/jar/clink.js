// Glass clinks for the marble jar, made with the Web Audio API (no sound files): a short tick of
// filtered noise for the contact, and three quickly fading high partials, slightly out of tune
// with each other the way small glass rings. Quiet by design, and rate-limited, so a whole pile
// tumbling reads as a soft rattle, never a din.
//
// Nothing plays before she has interacted with the page (the browser's autoplay rule), and the
// jar's sound switch turns it off for good (saved in this browser).
import { KEYS, readString, writeString } from '../storage.js';

const PARTIALS = [
  { ratio: 1, gain: 1, decay: 0.16 },
  { ratio: 2.76, gain: 0.45, decay: 0.08 },
  { ratio: 5.4, gain: 0.2, decay: 0.045 },
];
const MIN_GAP_MS = 26; // at most about 38 clinks a second
const MAX_VOICES = 6;
const MASTER = 0.2;

let ctx = null;
let master = null;
let noise = null;
let voices = 0;
let lastAt = 0;

export const soundOn = () => readString(KEYS.jarSound, 'on') !== 'off';
export const setSoundOn = (on) => writeString(KEYS.jarSound, on ? 'on' : 'off');

function ready() {
  if (!soundOn()) return false;
  // Only after a click, tap or key press on the page; before that an audio context can't start.
  if (navigator.userActivation && !navigator.userActivation.hasBeenActive) return false;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = MASTER;
    master.connect(ctx.destination);
    // 30 ms of white noise, reused for every tick.
    noise = ctx.createBuffer(1, Math.round(ctx.sampleRate * 0.03), ctx.sampleRate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx.state !== 'closed';
}

/**
 * One struck sound: a tick of high-passed noise for the contact, then sine partials (ratios of
 * `base`) each fading over its own time. Shared by every sound the jar makes.
 */
function strike({ base, partials, level, pan = 0, tickLevel = 0.35, tickHp = 3800, tickMs = 12, ringGain = 0.5 }) {
  const t = ctx.currentTime + 0.005;
  const out = ctx.createStereoPanner ? ctx.createStereoPanner() : ctx.createGain();
  if (out.pan) out.pan.value = Math.max(-1, Math.min(1, pan)) * 0.6;
  out.connect(master);

  const tick = ctx.createBufferSource();
  tick.buffer = noise;
  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = tickHp;
  const tickGain = ctx.createGain();
  tickGain.gain.setValueAtTime(Math.max(0.0002, tickLevel * level), t);
  tickGain.gain.exponentialRampToValueAtTime(0.0001, t + tickMs / 1000);
  tick.connect(hp).connect(tickGain).connect(out);
  tick.start(t);
  tick.stop(t + 0.03);

  let longest = 0;
  for (const p of partials) {
    // Partials past hearing (and near the sample rate's limit) are left out.
    if (base * p.ratio > Math.min(16000, ctx.sampleRate * 0.4)) continue;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.value = base * p.ratio * (1 + (Math.random() - 0.5) * 0.01);
    const g = ctx.createGain();
    const decay = p.decay * (0.7 + 0.6 * level);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, p.gain * level * ringGain), t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    osc.connect(g).connect(out);
    osc.start(t);
    osc.stop(t + decay + 0.02);
    longest = Math.max(longest, decay);
  }
  voices++;
  setTimeout(() => {
    voices--;
    out.disconnect();
  }, (longest + 0.05) * 1000);
}

/** Whether a sound may start now (rate limit, voice limit, sound switch, autoplay rule). */
function mayPlay(force = false) {
  const now = performance.now();
  if (!force && (now - lastAt < MIN_GAP_MS || voices >= MAX_VOICES)) return false;
  if (!ready()) return false;
  lastAt = now;
  return true;
}

const clamp01 = (x) => Math.min(1, Math.max(0, x));

/**
 * One clink. `strength` 0-1 (how hard the knock was), `pan` -1 (left) to 1 (right), `seed` 0-1
 * (which marble: each rings at its own pitch).
 */
export function clink(strength, pan = 0, seed = 0.5) {
  if (!mayPlay()) return;
  strike({ base: 2350 + seed * 1100, partials: PARTIALS, level: 0.18 + 0.82 * clamp01(strength), pan });
}

/** A marble from the top of the screen landing in the jar: brighter, with a longer ring. */
const PLINK = [
  { ratio: 1, gain: 1, decay: 0.32 },
  { ratio: 2.76, gain: 0.5, decay: 0.16 },
  { ratio: 5.4, gain: 0.22, decay: 0.07 },
  { ratio: 8.9, gain: 0.08, decay: 0.03 },
];
export function plink(strength, pan = 0, seed = 0.5) {
  if (!mayPlay(true)) return;
  strike({ base: 2900 + seed * 700, partials: PLINK, level: 0.55 + 0.45 * clamp01(strength), pan, tickLevel: 0.45, ringGain: 0.62 });
}

/** The cap's thread catching as it turns: a tiny dry metal tick. */
const TICK = [
  { ratio: 1, gain: 0.5, decay: 0.03 },
  { ratio: 3.1, gain: 0.25, decay: 0.015 },
];
export function threadTick(level = 0.5) {
  if (!mayPlay(true)) return;
  strike({ base: 1700 + Math.random() * 200, partials: TICK, level, tickLevel: 0.5, tickHp: 2600, tickMs: 8, ringGain: 0.35 });
}

/** The cap snugging down on the rim: a soft low knock under a short click. */
const SEAL = [
  { ratio: 1, gain: 1, decay: 0.07 },
  { ratio: 2.3, gain: 0.35, decay: 0.04 },
  { ratio: 6.2, gain: 0.12, decay: 0.02 },
];
export function sealClick() {
  if (!mayPlay(true)) return;
  strike({ base: 620, partials: SEAL, level: 0.7, tickLevel: 0.55, tickHp: 2200, tickMs: 14, ringGain: 0.55 });
}

/** The cap set down on the table: a muted metal ring. */
const TINK = [
  { ratio: 1, gain: 1, decay: 0.12 },
  { ratio: 2.4, gain: 0.45, decay: 0.07 },
  { ratio: 4.1, gain: 0.2, decay: 0.035 },
];
export function metalTink() {
  if (!mayPlay(true)) return;
  strike({ base: 1250, partials: TINK, level: 0.45, tickLevel: 0.3, tickHp: 3000, tickMs: 10, ringGain: 0.45 });
}
