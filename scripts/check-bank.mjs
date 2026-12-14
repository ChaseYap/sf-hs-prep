// Question bank check:  npm run check
//
// 1. Every built-in item passes the same validator as the import screen; ids and questions are unique.
// 2. Every math answer is re-solved here from the question text (not from the generator code),
//    for the built-in items and for thousands of samples of every generator template.
//    Exactly one option may be right: a distractor that is also correct is a failure.
// 3. No "released / official / authentic / past-exam" wording in items, AI prompts or UI code.
// 4. Coverage: true unique counts per section versus a full HSPT, and where the bank is too thin.
//
// Exit code 1 on any failure.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const { validateItem, contentKey, withShuffledOptions, ORIGINS } = await load('src/lib/items.js');
const { TEMPLATES, GENERATORS } = await load('src/data/generators.js');
const { buildPracticeBank, GENERATED_PER_SECTION } = await load('src/data/bank.js');
const { EXAMS } = await load('src/config/exams.js');
const { buildAIBatchPrompt } = await load('src/lib/ai/batch.js');
const { customTestPrompt } = await load('src/lib/ai/prompts.js');

const SAMPLES = Number(process.env.CHECK_SAMPLES || 3000); // per template
const failures = [];
const fail = (where, msg) => failures.push(`${where}: ${msg}`);
const MATH_SECTIONS = new Set(['Quantitative Skills', 'Mathematics', 'Star Math: Algebra & Functions', 'Star Math: Geometry & Data']);

// ====================================================================== number helpers
const EPS = 1e-9;
const near = (a, b, eps = EPS) => a !== null && b !== null && Math.abs(a - b) < eps;
const round9 = (v) => Math.round(v * 1e9) / 1e9;
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const ascii = (s) => String(s).replace(/−/g, '-');

/** Value of an answer option: "−3", "x = 7", "$59.50", "54 sq cm", "60π cubic inches", "x⁶", "11/12", "35°". */
function val(option) {
  let t = ascii(option).trim().replace(/^[a-z]\s*=\s*/i, '').replace(/^\$/, '');
  const pow = t.match(/^x([⁰¹²³⁴⁵⁶⁷⁸⁹]+)$/);
  if (pow) return Number([...pow[1]].map((c) => SUP.indexOf(c)).join(''));
  const m = t.match(/^(-?\d+(?:\.\d+)?)(?:\/(\d+))?/);
  if (!m) return null;
  return m[2] ? Number(m[1]) / Number(m[2]) : Number(m[1]);
}

/** Arithmetic in question text: 4 × 6 + 3, 5(4 − 2), 30% of 70, 1/4 of 84, 0.7 × 30, 3², optional x. */
function evalExpr(expr, x = null) {
  let s = ascii(expr).replace(/×/g, '*').replace(/÷/g, '/').replace(/·/g, '*');
  s = s.replace(/(\d+(?:\.\d+)?)%\s*of\s*(\d+(?:\.\d+)?)/g, '($1/100*$2)');
  s = s.replace(/(\d+)\/(\d+)\s+of\s+(\d+(?:\.\d+)?)/g, '($1/$2*$3)');
  s = s.replace(/([\dx)])²/g, '$1**2');
  if (x !== null) s = s.replace(/(\d)\s*x/g, '$1*x').replace(/\bx\b/g, `(${x})`);
  s = s.replace(/(\d|\))\s*\(/g, '$1*(');
  if (!/^[\d+\-*/().\s]+$/.test(s)) throw new Error(`cannot evaluate "${expr}"`);
  return Function(`"use strict"; return (${s});`)();
}

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const COINS = { quarter: 25, dime: 10, nickel: 5, penny: 1, pennie: 1 };
/** "One quarter, two dimes, and three pennies" → 48 (cents), or null if it is not a coin list. */
function coinValue(text) {
  const parts = [...text.toLowerCase().matchAll(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(quarter|dime|nickel|penn(?:y|ie))s?\b/g)];
  if (!parts.length) return null;
  return parts.reduce((t, p) => t + WORDS[p[1]] * COINS[p[2]], 0);
}

// ====================================================================== checks per pattern
/** Correct option has value `expected`; no other option does; option values are all different. */
function expectValue(item, expected, eps = EPS) {
  const vals = item.options.map(val);
  const shown = item.options[item.correctIndex];
  if (vals[item.correctIndex] === null) return `marked answer "${shown}" is not a number`;
  if (!near(vals[item.correctIndex], expected, eps)) return `marked answer "${shown}" but the math gives ${round9(expected)}`;
  for (let i = 0; i < 4; i++) {
    if (i === item.correctIndex) continue;
    if (vals[i] === null) return `option "${item.options[i]}" is not a number`;
    if (near(vals[i], expected, eps)) return `option "${item.options[i]}" is also correct`;
  }
  for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) {
    if (near(vals[i], vals[j], eps)) return `options "${item.options[i]}" and "${item.options[j]}" have the same value`;
  }
  return null;
}

/** Exactly one option passes `isRight(option)`, and it is the marked one. */
function exactlyOne(item, isRight, what) {
  const ok = item.options.map((o) => Boolean(isRight(o)));
  const n = ok.filter(Boolean).length;
  if (n !== 1) return `${n} options are ${what} (${item.options.filter((_, i) => ok[i]).join(' | ') || 'none'})`;
  if (!ok[item.correctIndex]) return `marked "${item.options[item.correctIndex]}" but the right one is "${item.options[ok.indexOf(true)]}"`;
  return null;
}

/** Next terms predicted by simple rule families that fit every given term (each rule confirmed by an extra term). */
function seriesPredictions(t) {
  const n = t.length;
  const preds = [];
  if (n >= 4 && t[1] !== t[0]) { // a(i+1) = r·a(i) + d: arithmetic, geometric, "double and add 1"
    const r = (t[2] - t[1]) / (t[1] - t[0]);
    const d = t[1] - r * t[0];
    if (t.every((v, i) => i === 0 || near(v, r * t[i - 1] + d))) preds.push(r * t[n - 1] + d);
  }
  if (n >= 4) { // constant second difference: squares, growing steps
    const d1 = t.slice(1).map((v, i) => v - t[i]);
    const d2 = d1.slice(1).map((v, i) => v - d1[i]);
    if (d2.every((v) => near(v, d2[0]))) preds.push(t[n - 1] + d1[d1.length - 1] + d2[0]);
  }
  if (n >= 5) { // two alternating operations (+c or ×c), each seen at least twice
    const steps = t.slice(1).map((v, i) => [t[i], v]);
    const opsFor = (parity) => {
      const obs = steps.filter((_, i) => i % 2 === parity);
      const ops = [];
      const add = obs[0][1] - obs[0][0];
      if (obs.every(([a, b]) => near(b - a, add))) ops.push((v) => v + add);
      if (obs[0][0] !== 0) {
        const mul = obs[0][1] / obs[0][0];
        if (obs.every(([a, b]) => near(b, a * mul))) ops.push((v) => v * mul);
      }
      return ops;
    };
    const nextParity = (n - 1) % 2;
    const next = opsFor(nextParity);
    if (next.length && opsFor(1 - nextParity).length) for (const op of next) preds.push(op(t[n - 1]));
  }
  return [...new Set(preds.map(round9))];
}

function statementTruth(text, V) {
  const T = text.trim();
  let m;
  if ((m = T.match(/^\(([abc])\) is greater than \(([abc])\), and \(\2\) is greater than \(([abc])\)$/))) return V[m[1]] > V[m[2]] && V[m[2]] > V[m[3]];
  if ((m = T.match(/^\(([abc])\) is greater than both \(([abc])\) and \(([abc])\)$/))) return V[m[1]] > V[m[2]] && V[m[1]] > V[m[3]];
  if ((m = T.match(/^\(([abc])\) is greater than \(([abc])\) \+ \(([abc])\)$/))) return V[m[1]] > V[m[2]] + V[m[3]];
  if ((m = T.match(/^\(([abc])\) is greater than \(([abc])\)$/))) return V[m[1]] > V[m[2]];
  if ((m = T.match(/^\(([abc])\) is less than \(([abc])\)$/))) return V[m[1]] < V[m[2]];
  if ((m = T.match(/^\(([abc])\) and \(([abc])\) are equal$/))) return V[m[1]] === V[m[2]];
  if (/^\(a\), \(b\), and \(c\) are equal$/.test(T)) return V.a === V.b && V.b === V.c;
  throw new Error(`unknown comparison statement "${text}"`);
}

const isPrime = (n) => {
  if (n < 2) return false;
  for (let d = 2; d * d <= n; d++) if (n % d === 0) return false;
  return true;
};
const sides = (o) => ascii(o).split(',').map(Number);
const parseLine = (o) => {
  const m = ascii(o).match(/^y = (-?\d*)x(?: ([+-]) (\d+))?$/);
  if (!m) return null;
  const slope = m[1] === '' ? 1 : m[1] === '-' ? -1 : Number(m[1]);
  return { slope, b: m[2] ? (m[2] === '-' ? -1 : 1) * Number(m[3]) : 0 };
};
const sameFn = (e1, e2) => [-3, -1, 0, 1, 2, 5, 9].every((x) => near(evalExpr(e1, x), evalExpr(e2, x)));

// Each entry: prompt pattern → checker returning an error string or null.
// Generated templates and hand-written items share these whenever the wording matches.
const N = '(−?\\d+)';
const SOLVERS = [
  ['series', /^Look at this series: (.+), \.\.\. What number should come next\?$/, (it, m) => {
    const t = m[1].split(', ').map((s) => Number(ascii(s)));
    const preds = seriesPredictions(t);
    if (preds.length !== 1) return preds.length ? `ambiguous: simple rules give ${preds.join(' or ')}` : 'no simple rule fits the series';
    return expectValue(it, preds[0]);
  }],
  ['compare', /^Examine \(a\), \(b\), and \(c\) and find the best answer\.\n\(a\) (.+)\n\(b\) (.+)\n\(c\) (.+)$/, (it, m) => {
    const V = {};
    ['a', 'b', 'c'].forEach((k, i) => {
      const coins = coinValue(m[i + 1]);
      V[k] = round9(coins !== null ? coins : evalExpr(m[i + 1]));
    });
    return exactlyOne(it, (o) => statementTruth(o, V), 'true');
  }],
  ['more-than-percent', /^What number is (\d+) more than (\d+)% of (\d+)\?$/, (it, m) => expectValue(it, (m[2] * m[3]) / 100 + Number(m[1]))],
  ['less-than-fraction', /^What number is (\d+) less than 1\/(\d+) of (\d+)\?$/, (it, m) => expectValue(it, m[3] / m[2] - m[1])],
  ['sum-percent-fraction', /^What is the sum of (\d+)% of (\d+) and 1\/(\d+) of (\d+)\?$/, (it, m) => expectValue(it, (m[1] * m[2]) / 100 + m[4] / m[3])],
  ['divided-by', /^What number divided by (\d+) is (\d+) more than (\d+)\?$/, (it, m) => expectValue(it, m[1] * (Number(m[2]) + Number(m[3])))],
  ['solve-x', /^Solve for x: (\d+)\(x − (\d+)\) = (−?\d+)$/, (it, m) => expectValue(it, Number(ascii(m[3])) / m[1] + Number(m[2]))],
  ['pythag-area', /one leg of length (\d+) cm and a hypotenuse of length (\d+) cm\. What is the area/, (it, m) => {
    const other = Math.sqrt(m[2] ** 2 - m[1] ** 2);
    if (!Number.isInteger(other)) return 'the other leg is not a whole number';
    return expectValue(it, (m[1] * other) / 2);
  }],
  ['discount', /originally priced at \$(\d+) is on sale for (\d+)% off\. What is the sale price/, (it, m) => expectValue(it, m[1] * (1 - m[2] / 100), 0.005)],
  ['ratio-groups', /^The ratio of (.+) to (.+) in .+ is (\d+) : (\d+)\. There are (\d+) in all\. How many (.+) are there\?$/, (it, m) => {
    const r = m[6] === m[1] ? Number(m[3]) : m[6] === m[2] ? Number(m[4]) : null;
    if (r === null) return `asks about "${m[6]}", which is neither group`;
    return expectValue(it, (m[5] / (Number(m[3]) + Number(m[4]))) * r);
  }],
  ['ratio-batch', /in a ratio of (\d+) to (\d+)\. If a batch uses (\d+) cups of \w+, how many cups of \w+ does it use\?$/, (it, m) => expectValue(it, (m[3] / m[1]) * m[2])],
  ['percent-saved', /saved (\d+)% of her \$(\d+) /, (it, m) => expectValue(it, (m[1] * m[2]) / 100, 0.005)],
  ['value-of', /^What is the value of (.+)\?$/, (it, m) => expectValue(it, evalExpr(m[1]))],
  ['fraction-sum', /^What is (\d+)\/(\d+) \+ (\d+)\/(\d+)\?$/, (it, m) => expectValue(it, m[1] / m[2] + m[3] / m[4])],
  ['rectangle', /perimeter of (\d+) cm and a length of (\d+) cm\. What is its area\?$/, (it, m) => {
    const w = m[1] / 2 - m[2];
    if (w <= 0) return 'impossible rectangle';
    return expectValue(it, m[2] * w);
  }],
  ['sqrt-between', /^The square root of (\d+) is between:$/, (it, m) =>
    exactlyOne(it, (o) => {
      const [lo, hi] = ascii(o).split(' and ').map(Number);
      return lo < Math.sqrt(m[1]) && Math.sqrt(m[1]) < hi;
    }, 'true bounds')],
  ['slope', new RegExp(`through the points \\(${N}, ${N}\\) and \\(${N}, ${N}\\)\\?$`), (it, m) => {
    const [x1, y1, x2, y2] = m.slice(1, 5).map((s) => Number(ascii(s)));
    return expectValue(it, (y2 - y1) / (x2 - x1));
  }],
  ['evaluate-f', new RegExp(`^If f\\(x\\) = ${N}x ([+−]) (\\d+), what is f\\(${N}\\)\\?$`), (it, m) => {
    const [mm, x] = [Number(ascii(m[1])), Number(ascii(m[4]))];
    return expectValue(it, mm * x + (m[2] === '+' ? 1 : -1) * Number(m[3]));
  }],
  ['exponents', /^Simplify \(x([⁰¹²³⁴⁵⁶⁷⁸⁹]+) · x([⁰¹²³⁴⁵⁶⁷⁸⁹]+)\) ÷ x([⁰¹²³⁴⁵⁶⁷⁸⁹]+), where x ≠ 0\.$/, (it, m) => {
    const e = (s) => Number([...s].map((c) => SUP.indexOf(c)).join(''));
    return expectValue(it, e(m[1]) + e(m[2]) - e(m[3]));
  }],
  ['system', /x \+ y = (\d+)\nx − y = (\d+)\nWhat is the value of ([xy])\?$/, (it, m) => {
    const [s, d] = [Number(m[1]), Number(m[2])];
    return expectValue(it, m[3] === 'x' ? (s + d) / 2 : (s - d) / 2);
  }],
  ['solve-n', new RegExp(`^Solve for n: ${N}n ([+−]) (\\d+) = ${N}$`), (it, m) => {
    const a = Number(ascii(m[1]));
    const b = (m[2] === '+' ? 1 : -1) * Number(m[3]);
    return expectValue(it, (Number(ascii(m[4])) - b) / a);
  }],
  ['cylinder', /radius of (\d+) inches and a height of (\d+) inches\. What is its volume in terms of π\?$/, (it, m) => expectValue(it, m[1] ** 2 * m[2])],
  ['mean-needed', /scored (\d+), (\d+), and (\d+) on the first three quizzes\..* exactly (\d+)\.$|scored (\d+), (\d+), and (\d+) on the first three quizzes\..* exactly (\d+)\?$/, (it, m) => {
    const [a, b, c, t] = (m[1] ? m.slice(1, 5) : m.slice(5, 9)).map(Number);
    const need = 4 * t - a - b - c;
    if (need > 100 || need < 0) return `needs an impossible quiz score (${need})`;
    return expectValue(it, need);
  }],
  ['similar-sides', /Side AB is (\d+) cm and corresponds to side DE, which is (\d+) cm\. Side BC is (\d+) cm\./, (it, m) => expectValue(it, (m[3] * m[2]) / m[1])],
  ['third-angle', /^Two angles of a triangle measure (\d+)° and (\d+)°\./, (it, m) => {
    const c = 180 - m[1] - m[2];
    if (c <= 0) return 'angles add to 180° or more';
    return expectValue(it, c);
  }],
  ['base-angle', /vertex angle of an isosceles triangle measures (\d+)°\./, (it, m) => expectValue(it, (180 - m[1]) / 2)],
  ['median', /^What is the median of this data set\?\n(.+)$/, (it, m) => {
    const v = m[1].split(', ').map(Number).sort((a, b) => a - b);
    if (v.length % 2 === 0) return 'even count: median would be an average';
    return expectValue(it, v[(v.length - 1) / 2]);
  }],
  ['counterexample-prime', /value of n² \+ n \+ (\d+) is a prime number\. Which value of n is a counterexample/, (it, m) =>
    exactlyOne(it, (o) => {
      const n = val(o);
      return !isPrime(n * n + n + Number(m[1]));
    }, 'counterexamples')],
  ['y-intercept', /^What is the y-intercept of the graph of (\d+)x \+ (\d+)y = (\d+)\?$/, (it, m) => expectValue(it, m[3] / m[2])],
  ['linear-cost', /the total cost is c = (\d+) \+ (\d+)h\. \w+ paid \$(\d+)\./, (it, m) => expectValue(it, (m[3] - m[1]) / m[2])],
  ['equivalent-equation', /^Which equation is equivalent to (.+) = (.+)\?$/, (it, m) =>
    exactlyOne(it, (o) => {
      const [l, r] = o.split(' = ');
      return sameFn(l, m[1]) && sameFn(r, m[2]);
    }, 'equivalent')],
  ['no-reciprocal', /^Which number does NOT have a reciprocal\?$/, (it) => exactlyOne(it, (o) => val(o) === 0, 'without a reciprocal')],
  ['line-through-point', new RegExp(`slope of ${N} and passes through the point \\(${N}, ${N}\\)\\?$`), (it, m) => {
    const [slope, px, py] = m.slice(1, 4).map((s) => Number(ascii(s)));
    return exactlyOne(it, (o) => {
      const L = parseLine(o);
      return L && L.slope === slope && near(L.slope * px + L.b, py);
    }, 'lines with that slope through that point');
  }],
  ['factoring-steps', /^Given: (.+) = 0\nStep 1: (.+) = 0\nStep 2: .+\nStep 3: x = (−?\d+) or x = (−?\d+)/, (it, m) => {
    if (!sameFn(m[1], m[2])) return `"${m[2]}" is not a factoring of "${m[1]}"`;
    for (const r of [m[3], m[4]]) if (!near(evalExpr(m[1], Number(ascii(r))), 0)) return `x = ${r} is not a root`;
    return it.options[it.correctIndex] === 'Zero Product Property' ? null : 'Step 2 is justified by the Zero Product Property';
  }],
  ['opposite-less', /"The opposite of a number is less than the number\." When is this statement true\?$/, (it) => {
    const truthFor = (x) => -x < x;
    const pattern = [-5, 0, 5].map(truthFor).join(); // false,false,true → positive numbers only
    const right = pattern === 'false,false,true' ? 'Only when the number is positive' : null;
    return it.options[it.correctIndex] === right ? null : `expected "${right}"`;
  }],
  ['multiplicative-inverse', new RegExp(`^What is the multiplicative inverse of ${N}\\?$`), (it, m) => expectValue(it, 1 / Number(ascii(m[1])))],
  ['triangle-sides', /^Which set of numbers could be the side lengths of a triangle\?$/, (it) =>
    exactlyOne(it, (o) => {
      const [a, b, c] = sides(o).sort((x, y) => x - y);
      return a + b > c;
    }, 'valid triangles')],
  ['point-on-circle', /diameter of (\d+) centimeters\. .* is (\d+) centimeters from its center\./, (it, m) => {
    const where = Number(m[2]) === m[1] / 2 ? 'on the circle' : Number(m[2]) < m[1] / 2 ? 'inside the circle' : 'outside the circle';
    return it.options[it.correctIndex].endsWith(`must be ${where}`) ? null : `the point must be ${where}`;
  }],
];

// Conceptual items with no arithmetic to recompute. Reviewed by hand; listed so nothing is skipped silently.
const MANUAL = {
  'star-geo-03': 'AA similarity: two right triangles with a 40° angle both have angles 90°, 40°, 50°',
};

function checkMath(item) {
  for (const [name, re, fn] of SOLVERS) {
    const m = item.prompt.match(re);
    if (!m) continue;
    try {
      return { solver: name, error: fn(item, m) };
    } catch (err) {
      return { solver: name, error: `checker error: ${err.message}` };
    }
  }
  if (MANUAL[item.id]) return { solver: 'manual', error: null };
  return { solver: null, error: 'no checker recognizes this question' };
}

// ====================================================================== honesty wording
const BANNED = /\b(released|official|authentic|past[- ]exams?|actual (test|exam)|real (test|exam|hspt|star))\b/i;
function scanText(where, text) {
  const m = String(text).match(BANNED);
  if (m) fail(where, `uses the word "${m[0]}"`);
}
const scanItem = (where, it) => [it.prompt, it.passage, it.explanation, it.sourceNote, ...it.options].forEach((t) => t && scanText(where, t));

// ====================================================================== 1. built-in items
const raw = ['hspt.json', 'star.json'].flatMap((f) => JSON.parse(fs.readFileSync(path.join(ROOT, 'src/data/items', f), 'utf8')));
const fixed = [];
const ids = new Set();
const keys = new Map();
for (const r of raw) {
  const where = `built-in ${r.id}`;
  if (ids.has(r.id)) fail(where, 'duplicate id');
  ids.add(r.id);
  const { item, errors } = validateItem(r, { id: r.id, origin: 'practice', requireExplanation: true });
  if (!item) {
    fail(where, errors.join('; '));
    continue;
  }
  const k = contentKey(item);
  if (keys.has(k)) fail(where, `same question as ${keys.get(k)}`);
  keys.set(k, r.id);
  scanItem(where, item);
  fixed.push(item);
}

const solverUse = {};
let manualCount = 0;
for (const it of fixed.filter((q) => MATH_SECTIONS.has(q.section))) {
  const { solver, error } = checkMath(it);
  if (solver === 'manual') manualCount++;
  if (solver) solverUse[solver] = (solverUse[solver] || 0) + 1;
  if (error) fail(`built-in ${it.id}`, error);
}

// Order-dependent options ("No mistakes" must stay D) survive the bank's option shuffling.
for (const it of fixed.filter((q) => q.options.some((o) => /no mistakes?/i.test(o)))) {
  for (let i = 0; i < 50; i++) {
    const s = withShuffledOptions(it);
    if (!/no mistakes?/i.test(s.options[3]) || s.options[s.correctIndex] !== it.options[it.correctIndex]) {
      fail(`built-in ${it.id}`, '"No mistakes" moved away from D when options were shuffled');
      break;
    }
  }
}

// ====================================================================== 2. generator templates
const templateStats = [];
for (const [name, make] of Object.entries(TEMPLATES)) {
  let nulls = 0;
  let bad = 0;
  const distinct = new Set();
  const seenErrors = new Set();
  for (let i = 0; i < SAMPLES; i++) {
    const r = make();
    if (!r) {
      nulls++;
      continue;
    }
    const where = `template ${name}`;
    const { item, errors } = validateItem(r, { id: `t${i}`, origin: 'practice', requireExplanation: true });
    if (!item) {
      bad++;
      if (!seenErrors.has(errors[0])) fail(where, `invalid item: ${errors.join('; ')}\n      prompt: ${r.prompt}`);
      seenErrors.add(errors[0]);
      continue;
    }
    distinct.add(contentKey(item));
    // Check the shuffled version, since that is what the student sees.
    const shown = withShuffledOptions(item);
    const { solver, error } = checkMath(shown);
    if (error) {
      bad++;
      if (seenErrors.size < 4 && !seenErrors.has(error)) {
        fail(where, `${error}\n      prompt: ${shown.prompt.replace(/\n/g, ' / ')}\n      options: ${shown.options.join(' | ')} (marked ${shown.options[shown.correctIndex]})`);
      }
      seenErrors.add(error);
    }
    if (i === 0 && solver) solverUse[solver] = (solverUse[solver] || 0) + 1;
    if (i < 200) scanItem(where, item);
  }
  templateStats.push({ name, nulls, bad, distinct: distinct.size });
}

// ====================================================================== 3. whole bank builds
const BUILDS = 40;
const perBuild = {};
for (let b = 0; b < BUILDS; b++) {
  const bank = buildPracticeBank(raw);
  const k = new Set();
  for (const it of bank) {
    const key = contentKey(it);
    if (k.has(key)) {
      fail(`bank build ${b + 1}`, `question appears twice: ${it.prompt.slice(0, 60)}`);
      break;
    }
    k.add(key);
    if (!ORIGINS[it.origin]) fail(`bank build ${b + 1}`, `unknown origin ${it.origin}`);
  }
  for (const it of bank) perBuild[it.section] = Math.min(perBuild[it.section] ?? Infinity, bank.filter((x) => x.section === it.section).length);
}

// ====================================================================== 4. AI prompts and UI wording
const sectionIds = (e) => EXAMS[e].sections.map((s) => s.id);
for (const e of ['HSPT', 'STAR']) {
  scanText(`AI batch prompt (${e})`, buildAIBatchPrompt(e, sectionIds(e), 3, fixed));
  const cfg = { questionCount: 10, topics: sectionIds(e), difficulty: 'Mixed', focusNotes: '' };
  scanText(`AI custom-test prompt (${e})`, customTestPrompt(e, cfg, fixed));
}
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(path.join(dir, d.name)) : [path.join(dir, d.name)]));
for (const file of walk(path.join(ROOT, 'src')).filter((f) => /\.(jsx?|css|html)$/.test(f))) {
  fs.readFileSync(file, 'utf8').split('\n').forEach((line, i) => {
    if (BANNED.test(line)) fail(`${path.relative(ROOT, file)}:${i + 1}`, `wording: ${line.trim().slice(0, 90)}`);
  });
}

// ====================================================================== report
const pad = (s, n) => String(s).padEnd(n);
const lpad = (s, n) => String(s).padStart(n);
console.log(`\nBuilt-in items: ${fixed.length} (${raw.length} in the JSON files), all validated.`);
console.log(`Math items checked: ${fixed.filter((q) => MATH_SECTIONS.has(q.section)).length} built-in (${manualCount} conceptual, reviewed by hand) + ${SAMPLES} samples × ${Object.keys(TEMPLATES).length} templates.`);

console.log('\nGenerator templates (samples → distinct questions, failed, no clean distractors):');
for (const t of templateStats) {
  console.log(`  ${pad(t.name, 20)} ${lpad(t.distinct, 6)} distinct   ${lpad(t.bad, 4)} failed   ${lpad(Math.round((t.nulls / SAMPLES) * 100), 3)}% retried`);
}

console.log('\nCoverage per section (unique questions; no padding).');
console.log('"generated" = math questions made per build, out of the distinct ones the templates can make.');
const W = 44;
console.log(`  ${pad('Section', W)} ${lpad('written', 7)} ${lpad('generated', 15)} ${lpad('in bank', 7)} ${lpad('full test', 9)}  status`);
const thin = [];
for (const exam of Object.values(EXAMS)) {
  for (const s of exam.sections) {
    const written = fixed.filter((q) => q.section === s.id).length;
    const capacity = (GENERATORS[s.id] || []).reduce((t, n) => t + (templateStats.find((x) => x.name === n)?.distinct || 0), 0);
    const inBank = perBuild[s.id] ?? written;
    const gen = GENERATED_PER_SECTION[s.id] ? `${GENERATED_PER_SECTION[s.id]} of ${capacity}+` : '0';
    let status = 'adaptive (no fixed length)';
    if (s.fullTest) {
      status = inBank >= s.fullTest ? 'enough for a full section' : `TOO THIN: ${inBank} of ${s.fullTest}`;
      if (inBank < s.fullTest) thin.push(`${s.id} (${inBank} of ${s.fullTest})`);
    }
    console.log(`  ${pad(`${exam.label}: ${s.id}`, W)} ${lpad(written, 7)} ${lpad(gen, 15)} ${lpad(inBank, 7)} ${lpad(s.fullTest || '—', 9)}  ${status}`);
  }
}
if (thin.length) console.log(`\nToo thin for a full HSPT simulation: ${thin.join(', ')}. Import or AI questions can fill these.`);

if (failures.length) {
  console.log(`\nFAILED (${failures.length}):`);
  for (const f of failures) console.log(`  ✗ ${f}`);
  process.exitCode = 1;
} else {
  console.log('\nAll checks passed.');
}
