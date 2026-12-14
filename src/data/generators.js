// Number-based question templates for the four math sections.
// Each template returns a raw question in the shared format (src/lib/items.js) with the
// correct answer first, or null when the random numbers left fewer than three clean,
// distinct wrong answers (the bank builder just tries again).
// scripts/check-bank.mjs re-solves the output of every template independently.
import { pickRandom, randInt, shuffleArray } from '../lib/random.js';

const QS = 'Quantitative Skills';
const MATH = 'Mathematics';
const ALG = 'Star Math: Algebra & Functions';
const GEO = 'Star Math: Geometry & Data';

// ------------------------------------------------------------------ formatting
const MINUS = '−';
/** −3 with a real minus sign, matching the hand-written items. */
const num = (n) => (n < 0 ? `${MINUS}${-n}` : `${n}`);
const paren = (n) => (n < 0 ? `(${num(n)})` : num(n));
/** "+ 4" or "− 4" after a term. */
const signed = (n) => (n < 0 ? `${MINUS} ${-n}` : `+ ${n}`);
const SUP = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const sup = (n) => String(n).replace(/\d/g, (d) => SUP[d]);
/** Whole-cent amounts only: $12, $59.50. */
const money = (cents) => (cents % 100 === 0 ? `$${cents / 100}` : `$${(cents / 100).toFixed(2)}`);
const gcd = (a, b) => (b ? gcd(b, a % b) : Math.abs(a));
const lcm = (a, b) => (a / gcd(a, b)) * b;
function frac(n, d) {
  if (d < 0) [n, d] = [-n, -d];
  const g = gcd(n, d) || 1;
  [n, d] = [n / g, d / g];
  return d === 1 ? num(n) : `${n < 0 ? MINUS : ''}${Math.abs(n)}/${d}`;
}
/** Keeps whole numbers only, formatted. */
const ints = (...xs) => xs.filter((x) => Number.isInteger(x)).map(num);

/** Correct answer first + the first three distinct wrong answers, or null. */
function q(template, section, difficulty, prompt, correct, candidates, explanation) {
  const seen = new Set([correct]);
  const wrong = [];
  for (const c of candidates) {
    if (typeof c !== 'string' || !c || /NaN|Infinity/.test(c) || seen.has(c)) continue;
    seen.add(c);
    wrong.push(c);
    if (wrong.length === 3) break;
  }
  if (wrong.length < 3) return null;
  return { template, section, difficulty, passage: null, prompt, options: [correct, ...wrong], correctIndex: 0, explanation };
}

const seriesPrompt = (t) => `Look at this series: ${t.map(num).join(', ')}, ... What number should come next?`;

// ------------------------------------------------------------------ (a)/(b)/(c) comparisons
// Each form builds an expression worth exactly v, plus its worked solution.
const COMPARE_FORMS = [
  (v) => {
    const p = randInt(2, 9);
    const r = randInt(2, 9);
    return p * r < v ? [`${p} × ${r} + ${v - p * r}`, `${p} × ${r} + ${v - p * r} = ${p * r} + ${v - p * r} = ${v}`] : null;
  },
  (v) => {
    const p = randInt(2, 9);
    const r = randInt(2, 9);
    return p * r > v ? [`${p} × ${r} ${MINUS} ${p * r - v}`, `${p} × ${r} ${MINUS} ${p * r - v} = ${p * r} ${MINUS} ${p * r - v} = ${v}`] : null;
  },
  (v) => {
    const d = randInt(2, 5);
    return [`1/${d} of ${v * d}`, `1/${d} of ${v * d} = ${v * d} ÷ ${d} = ${v}`];
  },
  (v) => {
    const pct = pickRandom([10, 20, 25, 50]);
    return [`${pct}% of ${(v * 100) / pct}`, `${pct}% of ${(v * 100) / pct} = ${v}`];
  },
  (v) => {
    const ps = [2, 3, 4, 5, 6, 7, 8, 9].filter((p) => v % p === 0 && v / p >= 3);
    if (!ps.length) return null;
    const p = pickRandom(ps);
    const s = v / p;
    const r = randInt(1, s - 1);
    return [`${p}(${s - r} + ${r})`, `${p}(${s - r} + ${r}) = ${p} × ${s} = ${v}`];
  },
  (v) => {
    const b = randInt(2, 6);
    const c = randInt(2, 6);
    return b * c < v ? [`${v - b * c} + ${b} × ${c}`, `${v - b * c} + ${b} × ${c} = ${v - b * c} + ${b * c} = ${v}`] : null;
  },
];

function exprWithValue(v, avoid = []) {
  for (let i = 0; i < 40; i++) {
    const e = pickRandom(COMPARE_FORMS)(v);
    if (e && !avoid.includes(e[0])) return e;
  }
  return [`1/2 of ${v * 2}`, `1/2 of ${v * 2} = ${v}`];
}

const L3 = ['a', 'b', 'c'];
const PERMS = [['a', 'b', 'c'], ['a', 'c', 'b'], ['b', 'a', 'c'], ['b', 'c', 'a'], ['c', 'a', 'b'], ['c', 'b', 'a']];

/** Every answer statement this template uses, with its truth for values V. `key` groups same-meaning statements. */
function compareStatements(V) {
  const s = [];
  const add = (text, truth, key, weight) => s.push({ text, truth, key, weight });
  for (const x of L3) {
    for (const y of L3) {
      if (x === y) continue;
      add(`(${x}) is greater than (${y})`, V[x] > V[y], `gt${x}${y}`, 1);
      add(`(${x}) is less than (${y})`, V[x] < V[y], `gt${y}${x}`, 1);
      if (x < y) add(`(${x}) and (${y}) are equal`, V[x] === V[y], `eq${x}${y}`, 2);
    }
    const [y, z] = L3.filter((l) => l !== x);
    add(`(${x}) is greater than both (${y}) and (${z})`, V[x] > V[y] && V[x] > V[z], `max${x}`, 2);
  }
  add('(a), (b), and (c) are equal', V.a === V.b && V.b === V.c, 'eqabc', 3);
  for (const [x, y, z] of PERMS) {
    add(`(${x}) is greater than (${y}), and (${y}) is greater than (${z})`, V[x] > V[y] && V[y] > V[z], `ord${x}${y}${z}`, 3);
  }
  return s;
}

function weightedPick(list) {
  let r = Math.random() * list.reduce((t, x) => t + x.weight, 0);
  for (const x of list) {
    r -= x.weight;
    if (r <= 0) return x;
  }
  return list[list.length - 1];
}

// ------------------------------------------------------------------ templates
const RATIO_GROUPS = [
  ['eighth graders', 'seventh graders', 'the SF Math Circle'],
  ['cats', 'dogs', 'an animal shelter'],
  ['red marbles', 'blue marbles', 'a jar'],
  ['fiction books', 'nonfiction books', 'a class library'],
  ['sopranos', 'altos', 'a choir'],
];

export const TEMPLATES = {
  // ---------------- HSPT Quantitative Skills: number series
  'series.arith': () => {
    const down = Math.random() < 0.35;
    const step = randInt(3, 12);
    const d = down ? -step : step;
    const start = down ? randInt(70, 99) : randInt(2, 40);
    const t = [0, 1, 2, 3, 4].map((i) => start + i * d);
    const ans = start + 5 * d;
    return q('series.arith', QS, 'Standard', seriesPrompt(t), num(ans), ints(ans + 1, ans - 1, ans + 2, ans - 2, ans + d),
      `Each number ${down ? 'goes down' : 'goes up'} by ${step}: ${t[4]} ${down ? MINUS : '+'} ${step} = ${ans}.`);
  },

  'series.growing': () => {
    const d0 = randInt(1, 5);
    const t = [randInt(2, 20)];
    for (let i = 0; i < 4; i++) t.push(t[i] + d0 + i);
    const ans = t[4] + d0 + 4;
    return q('series.growing', QS, 'Challenge', seriesPrompt(t), num(ans), ints(ans - 1, ans + 1, ans + 2, ans - 2),
      `The amount added grows by 1 each time: +${d0}, +${d0 + 1}, +${d0 + 2}, +${d0 + 3}. Next comes +${d0 + 4}: ${t[4]} + ${d0 + 4} = ${ans}.`);
  },

  'series.alternating': () => {
    if (Math.random() < 0.5) {
      const m = randInt(2, 3);
      const k = randInt(1, 6);
      const t = [randInt(2, 6)];
      for (let i = 0; i < 4; i++) t.push(i % 2 === 0 ? t[i] * m : t[i] + k);
      const ans = t[4] * m;
      return q('series.alternating', QS, 'Challenge', seriesPrompt(t), num(ans), ints(t[4] + k, ans + k, ans - k, ans + 1),
        `The steps alternate: ×${m}, +${k}, ×${m}, +${k}. Next is ×${m}: ${t[4]} × ${m} = ${ans}.`);
    }
    const a = randInt(4, 9);
    const b = randInt(1, a - 2);
    const t = [randInt(5, 30)];
    for (let i = 0; i < 4; i++) t.push(i % 2 === 0 ? t[i] + a : t[i] - b);
    const ans = t[4] + a;
    return q('series.alternating', QS, 'Challenge', seriesPrompt(t), num(ans), ints(t[4] - b, ans + 1, ans - 1, t[4] + b),
      `The steps alternate: +${a}, ${MINUS}${b}, +${a}, ${MINUS}${b}. Next is +${a}: ${t[4]} + ${a} = ${ans}.`);
  },

  'series.geometric': () => {
    if (Math.random() < 0.3) {
      const ans = randInt(1, 5);
      const t = [32, 16, 8, 4, 2].map((f) => ans * f);
      return q('series.geometric', QS, 'Standard', seriesPrompt(t), num(ans), ints(0, ans + 1, ans + 2, t[4] - 1, ans - 1),
        `Each number is half of the one before it: ${t[4]} ÷ 2 = ${ans}.`);
    }
    const ratio = randInt(2, 3);
    const start = randInt(1, 5);
    const t = Array.from({ length: ratio === 2 ? 5 : 4 }, (_, i) => start * ratio ** i);
    const last = t[t.length - 1];
    const ans = last * ratio;
    return q('series.geometric', QS, 'Standard', seriesPrompt(t), num(ans),
      ints(last + (last - t[t.length - 2]), ans + ratio, ans - start, ans + start, ans - 1),
      `Each number is multiplied by ${ratio}: ${last} × ${ratio} = ${ans}.`);
  },

  'series.squares': () => {
    const n0 = randInt(1, 4);
    const k = randInt(-1, 5);
    const t = [0, 1, 2, 3, 4].map((i) => (n0 + i) ** 2 + k);
    const ans = (n0 + 5) ** 2 + k;
    const tail = k > 0 ? ` + ${k}` : k < 0 ? ` ${MINUS} ${-k}` : '';
    const rule = k === 0 ? 'Each number is a perfect square' : `Each number is a perfect square ${k > 0 ? 'plus' : 'minus'} ${Math.abs(k)}`;
    return q('series.squares', QS, 'Advanced', seriesPrompt(t), num(ans), ints(ans + 1, ans - 1, t[4] + (t[4] - t[3]), ans + 2),
      `${rule}: ${n0}²${tail}, ${n0 + 1}²${tail}, and so on. Next is ${n0 + 5}²${tail} = ${ans}.`);
  },

  'series.double': () => {
    const d = pickRandom([1, 2, 3, -1]);
    const t = [randInt(2, 6)];
    for (let i = 0; i < 4; i++) t.push(t[i] * 2 + d);
    const ans = t[4] * 2 + d;
    return q('series.double', QS, 'Advanced', seriesPrompt(t), num(ans), ints(t[4] * 2, ans + 1, ans + 2, t[4] + (t[4] - t[3])),
      `Each number is doubled, then ${d > 0 ? `${d} is added` : `${-d} is subtracted`}: ${t[4]} × 2 ${d > 0 ? '+' : MINUS} ${Math.abs(d)} = ${ans}.`);
  },

  // ---------------- HSPT Quantitative Skills: (a)/(b)/(c) comparison
  'compare.abc': () => {
    const A = randInt(10, 60);
    const B = Math.random() < 0.4 ? A : randInt(10, 60);
    const C = Math.random() < 0.25 ? pickRandom([A, B]) : randInt(10, 60);
    const ea = exprWithValue(A);
    const eb = exprWithValue(B, [ea[0]]);
    const ec = exprWithValue(C, [ea[0], eb[0]]);
    const all = compareStatements({ a: A, b: B, c: C });
    const right = weightedPick(all.filter((s) => s.truth));
    const keys = new Set([right.key]);
    const wrong = [];
    for (const s of shuffleArray(all.filter((x) => !x.truth))) {
      if (keys.has(s.key)) continue;
      keys.add(s.key);
      wrong.push(s.text);
      if (wrong.length === 3) break;
    }
    return q('compare.abc', QS, 'Challenge',
      `Examine (a), (b), and (c) and find the best answer.\n(a) ${ea[0]}\n(b) ${eb[0]}\n(c) ${ec[0]}`,
      right.text, wrong, `(a) ${ea[1]}; (b) ${eb[1]}; (c) ${ec[1]}. So ${right.text}.`);
  },

  // ---------------- HSPT Quantitative Skills: number manipulation
  'manip.more': () => {
    const p = pickRandom([10, 20, 25, 30, 40, 50, 75]);
    const n = randInt(2, 9) * 20;
    const part = (p * n) / 100;
    const k = randInt(3, 15);
    const ans = part + k;
    return q('manip.more', QS, 'Standard', `What number is ${k} more than ${p}% of ${n}?`, num(ans), ints(part, part - k, n + k, ans + 10, ans - 1),
      `${p}% of ${n} is ${part}, and ${k} more than ${part} is ${ans}.`);
  },

  'manip.less': () => {
    const d = randInt(2, 6);
    const share = randInt(6, 15);
    const m = d * share;
    const k = randInt(2, share - 1);
    const ans = share - k;
    return q('manip.less', QS, 'Standard', `What number is ${k} less than 1/${d} of ${m}?`, num(ans), ints(share + k, m - k, share, ans - 1, ans + 1),
      `1/${d} of ${m} is ${m} ÷ ${d} = ${share}, and ${k} less than ${share} is ${ans}.`);
  },

  'manip.sum': () => {
    const p = pickRandom([10, 20, 25, 50]);
    const n = randInt(2, 9) * 20;
    const d = randInt(2, 5);
    const m = d * randInt(4, 12);
    const p1 = (p * n) / 100;
    const p2 = m / d;
    const ans = p1 + p2;
    return q('manip.sum', QS, 'Standard', `What is the sum of ${p}% of ${n} and 1/${d} of ${m}?`, num(ans), ints(ans + 5, Math.abs(p1 - p2), ans + 10, p1 + m, ans - 1),
      `${p}% of ${n} is ${p1}, and 1/${d} of ${m} is ${p2}. ${p1} + ${p2} = ${ans}.`);
  },

  'manip.divided': () => {
    const d = randInt(2, 9);
    const k = randInt(2, 9);
    const r = randInt(3, 12);
    const ans = d * (k + r);
    return q('manip.divided', QS, 'Challenge', `What number divided by ${d} is ${k} more than ${r}?`, num(ans), ints(k + r, d * r + k, d * k + r, ans + d, ans - d),
      `${k} more than ${r} is ${k + r}. The number divided by ${d} equals ${k + r}, so the number is ${d} × ${k + r} = ${ans}.`);
  },

  // ---------------- HSPT Mathematics
  'math.linear': () => {
    const a = randInt(2, 7);
    const b = randInt(1, 6);
    const x = randInt(b + 1, b + 12);
    const c = a * (x - b);
    return q('math.linear', MATH, 'Standard', `Solve for x: ${a}(x ${MINUS} ${b}) = ${c}`, `x = ${x}`,
      ints(x - b, x + b, c - b, x - 2 * b, x + 1).map((s) => `x = ${s}`),
      `Divide both sides by ${a}: x ${MINUS} ${b} = ${c / a}. Then add ${b} to both sides: x = ${x}.`);
  },

  'math.pythagArea': () => {
    const [p, r, hyp] = pickRandom([[3, 4, 5], [5, 12, 13], [6, 8, 10], [8, 15, 17], [9, 12, 15], [12, 16, 20], [7, 24, 25]]);
    const [given, other] = Math.random() < 0.5 ? [p, r] : [r, p];
    const area = (given * other) / 2;
    const sq = (v) => `${num(Math.round(v * 100) / 100)} sq cm`;
    return q('math.pythagArea', MATH, 'Challenge',
      `A right triangle has one leg of length ${given} cm and a hypotenuse of length ${hyp} cm. What is the area of the triangle?`,
      sq(area), [sq(given * other), sq((given * hyp) / 2), sq(given + other + hyp), sq(area + given)],
      `By the Pythagorean theorem, ${given}² + b² = ${hyp}², so b² = ${hyp * hyp - given * given} and the other leg is ${other} cm. Area = ½ × ${given} × ${other} = ${area} sq cm.`);
  },

  'math.discount': () => {
    const thing = pickRandom(['graphing calculator', 'backpack', 'pair of running shoes', 'skateboard', 'keyboard', 'jacket']);
    const price = randInt(4, 15) * 10;
    const pct = pickRandom([10, 15, 20, 25, 30, 40]);
    const sale = price * (100 - pct); // cents
    const saved = price * pct; // cents
    return q('math.discount', MATH, 'Standard',
      `A ${thing} originally priced at $${price} is on sale for ${pct}% off. What is the sale price before tax?`,
      money(sale), [price > pct ? money((price - pct) * 100) : null, money(saved), money(price * (100 + pct)), money(sale - 500)],
      `${pct}% of $${price} is ${money(saved)}. The sale price is $${price} ${MINUS} ${money(saved)} = ${money(sale)}.`);
  },

  'math.ratio': () => {
    let r1;
    let r2;
    do {
      r1 = randInt(2, 7);
      r2 = randInt(2, 7);
    } while (r1 === r2 || gcd(r1, r2) !== 1);
    const mult = randInt(3, 9);
    const total = (r1 + r2) * mult;
    const [g1, g2, place] = pickRandom(RATIO_GROUPS);
    const [askName, askR, otherR] = Math.random() < 0.5 ? [g1, r1, r2] : [g2, r2, r1];
    const ans = askR * mult;
    return q('math.ratio', MATH, 'Challenge',
      `The ratio of ${g1} to ${g2} in ${place} is ${r1} : ${r2}. There are ${total} in all. How many ${askName} are there?`,
      num(ans), ints(otherR * mult, total - askR, Math.round(total / 2), ans + mult, askR * (mult + 1)),
      `${r1} + ${r2} = ${r1 + r2} parts, so each part is ${total} ÷ ${r1 + r2} = ${mult}. The ${askName} make up ${askR} parts: ${askR} × ${mult} = ${ans}.`);
  },

  'math.orderOps': () => {
    if (Math.random() < 0.5) {
      const a = randInt(2, 20);
      const b = randInt(2, 9);
      const c = randInt(2, 9);
      const d = randInt(1, Math.min(20, a + b * c - 1));
      const ans = a + b * c - d;
      return q('math.orderOps', MATH, 'Standard', `What is the value of ${a} + ${b} × ${c} ${MINUS} ${d}?`, num(ans),
        ints((a + b) * c - d, a + b * (c - d), a + b * c + d, ans + 1),
        `Multiply first: ${b} × ${c} = ${b * c}. Then add and subtract from left to right: ${a} + ${b * c} ${MINUS} ${d} = ${ans}.`);
    }
    const d = randInt(2, 6);
    const c = d * randInt(2, 9);
    const a = randInt(2, 9);
    const b = randInt(2, 9);
    const ans = a * b - c / d;
    return q('math.orderOps', MATH, 'Standard', `What is the value of ${a} × ${b} ${MINUS} ${c} ÷ ${d}?`, num(ans),
      ints((a * b - c) / d, a * (b - c / d), a * b - c, ans + d, ans - 1),
      `Multiply and divide before you subtract: ${a} × ${b} = ${a * b} and ${c} ÷ ${d} = ${c / d}. Then ${a * b} ${MINUS} ${c / d} = ${num(ans)}.`);
  },

  'math.fraction': () => {
    let a;
    let b;
    let c;
    let d;
    do {
      b = randInt(2, 9);
      d = randInt(2, 9);
      a = randInt(1, b - 1);
      c = randInt(1, d - 1);
    } while (b === d || gcd(a, b) !== 1 || gcd(c, d) !== 1);
    const den = lcm(b, d);
    const top = a * (den / b) + c * (den / d);
    const answer = frac(top, den);
    const wrong = [[a + c, b + d], [a * c, b * d], [a + c, den], [a + c, b * d]]
      .filter(([n, m]) => Math.abs(n / m - top / den) > 1e-9)
      .map(([n, m]) => frac(n, m));
    return q('math.fraction', MATH, 'Standard', `What is ${a}/${b} + ${c}/${d}?`, answer, wrong,
      `Use the common denominator ${den}: ${a}/${b} = ${(a * den) / b}/${den} and ${c}/${d} = ${(c * den) / d}/${den}. Add the numerators: ${top}/${den}${answer !== `${top}/${den}` ? `, which simplifies to ${answer}` : ''}.`);
  },

  'math.rectangle': () => {
    const L = randInt(5, 15);
    const W = randInt(2, L - 1);
    const P = 2 * (L + W);
    const sq = (v) => `${v} sq cm`;
    return q('math.rectangle', MATH, 'Challenge', `A rectangle has a perimeter of ${P} cm and a length of ${L} cm. What is its area?`, sq(L * W),
      [sq(P * L), sq((P - L) * L), sq((P / 2) * L), sq(L * W * 2), sq(L + W)],
      `Length + width = ${P} ÷ 2 = ${P / 2}, so the width is ${P / 2} ${MINUS} ${L} = ${W} cm. Area = ${L} × ${W} = ${L * W} sq cm.`);
  },

  // ---------------- Star Math: Algebra & Functions
  'alg.slope': () => {
    const m = pickRandom([-4, -3, -2, -1, 1, 2, 3, 4, 5]);
    const x1 = randInt(-4, 4);
    const y1 = randInt(-5, 6);
    const dx = randInt(2, 5);
    const x2 = x1 + dx;
    const y2 = y1 + m * dx;
    return q('alg.slope', ALG, 'Challenge', `What is the slope of the line through the points (${num(x1)}, ${num(y1)}) and (${num(x2)}, ${num(y2)})?`,
      num(m), [num(-m), frac(1, m), num(m + 1), num(m - 1)],
      `Slope = (y₂ ${MINUS} y₁) ÷ (x₂ ${MINUS} x₁) = (${num(y2)} ${MINUS} ${paren(y1)}) ÷ (${num(x2)} ${MINUS} ${paren(x1)}) = ${num(y2 - y1)} ÷ ${dx} = ${num(m)}.`);
  },

  'alg.evaluate': () => {
    const m = randInt(2, 6) * (Math.random() < 0.4 ? -1 : 1);
    let b;
    do b = randInt(-9, 12);
    while (b === 0);
    let x;
    do x = randInt(-3, 6);
    while (x === 0);
    const y = m * x + b;
    return q('alg.evaluate', ALG, 'Standard', `If f(x) = ${num(m)}x ${signed(b)}, what is f(${num(x)})?`, num(y),
      ints(m * x - b, m + x + b, -y, m * x, y + m),
      `Substitute x = ${num(x)}: f(${num(x)}) = ${num(m)} × ${paren(x)} ${signed(b)} = ${num(m * x)} ${signed(b)} = ${num(y)}.`);
  },

  'alg.exponent': () => {
    const a = randInt(2, 6);
    const b = randInt(2, 6);
    const c = randInt(2, a + b - 2);
    const e = a + b - c;
    const pow = (k) => `x${sup(k)}`;
    const wrong = [a * b - c, a + b + c, a * b, a - b + c, (a + b) / c].filter((k) => Number.isInteger(k) && k > 0 && k !== e);
    return q('alg.exponent', ALG, 'Advanced', `Simplify (x${sup(a)} · x${sup(b)}) ÷ x${sup(c)}, where x ≠ 0.`, pow(e), wrong.map(pow),
      `When you multiply powers of x, add the exponents: x${sup(a)} · x${sup(b)} = x${sup(a + b)}. When you divide, subtract them: ${a + b} ${MINUS} ${c} = ${e}. The answer is ${pow(e)}.`);
  },

  'alg.system': () => {
    const x = randInt(5, 14);
    const y = randInt(2, x - 1);
    const s = x + y;
    const d = x - y;
    const askX = Math.random() < 0.6;
    const prompt = `Consider the system of equations:\nx + y = ${s}\nx ${MINUS} y = ${d}\nWhat is the value of ${askX ? 'x' : 'y'}?`;
    return askX
      ? q('alg.system', ALG, 'Advanced', prompt, num(x), ints(y, s, d, s - d, x + 1), `Add the two equations: 2x = ${s} + ${d} = ${s + d}, so x = ${x}.`)
      : q('alg.system', ALG, 'Advanced', prompt, num(y), ints(x, s, d, s + d, y + 1),
        `Subtract the second equation from the first: 2y = ${s} ${MINUS} ${d} = ${s - d}, so y = ${y}.`);
  },

  'alg.twostep': () => {
    let n;
    do n = randInt(-6, 12);
    while (n === 0);
    const a = randInt(2, 9) * (Math.random() < 0.3 ? -1 : 1);
    let b;
    do b = randInt(-15, 15);
    while (b === 0);
    const c = a * n + b;
    return q('alg.twostep', ALG, 'Standard', `Solve for n: ${num(a)}n ${signed(b)} = ${num(c)}`, `n = ${num(n)}`,
      ints((c + b) / a, c - b, -n, (c - b) * a, n + 1).map((s) => `n = ${s}`),
      `${b > 0 ? `Subtract ${b} from` : `Add ${-b} to`} both sides: ${num(a)}n = ${num(c - b)}. Divide both sides by ${num(a)}: n = ${num(n)}.`);
  },

  // ---------------- Star Math: Geometry & Data
  'geo.cylinder': () => {
    const r = randInt(2, 6);
    const h = randInt(3, 10);
    const V = r * r * h;
    const vol = (k) => `${k}π cubic inches`;
    return q('geo.cylinder', GEO, 'Challenge', `A cylinder has a radius of ${r} inches and a height of ${h} inches. What is its volume in terms of π?`, vol(V),
      [2 * r * h, r * h, 4 * r * r * h, (r * r * h) / 3, 2 * r * r * h].filter(Number.isInteger).map(vol),
      `V = πr²h = π × ${r}² × ${h} = π × ${r * r} × ${h} = ${V}π cubic inches.`);
  },

  'geo.mean': () => {
    const t = randInt(80, 93);
    const s1 = t - randInt(2, 6);
    const s2 = t + randInt(1, 5);
    const s3 = t - randInt(1, 4);
    const s4 = 4 * t - s1 - s2 - s3;
    if (s4 > 100) return null;
    const name = pickRandom(['Maya', 'Diego', 'Priya', 'Sam', 'Lin']);
    return q('geo.mean', GEO, 'Challenge',
      `${name} scored ${s1}, ${s2}, and ${s3} on the first three quizzes. What score on the fourth quiz would make the mean (average) of all four scores exactly ${t}?`,
      num(s4), ints(t, s4 - 3, s4 + 4, Math.round((s1 + s2 + s3) / 3)),
      `A mean of ${t} over 4 quizzes needs ${t} × 4 = ${4 * t} points in total. The first three add up to ${s1 + s2 + s3}, so the fourth score must be ${4 * t} ${MINUS} ${s1 + s2 + s3} = ${s4}.`);
  },

  'geo.similar': () => {
    const k = randInt(2, 4);
    const ab = randInt(4, 9);
    const bc = randInt(5, 11);
    const de = ab * k;
    const ef = bc * k;
    const cm = (v) => `${v} cm`;
    return q('geo.similar', GEO, 'Standard',
      `Triangle ABC is similar to triangle DEF. Side AB is ${ab} cm and corresponds to side DE, which is ${de} cm. Side BC is ${bc} cm. How long is the corresponding side EF?`,
      cm(ef), [cm(bc + (de - ab)), cm(bc * (k + 1)), cm(de + bc), cm(ef - k)],
      `The scale factor is ${de} ÷ ${ab} = ${k}. EF = ${bc} × ${k} = ${ef} cm.`);
  },

  'geo.triangleAngle': () => {
    const deg = (v) => `${v}°`;
    if (Math.random() < 0.5) {
      const A = randInt(25, 85);
      const B = randInt(20, 150 - A);
      const C = 180 - A - B;
      return q('geo.triangleAngle', GEO, 'Standard', `Two angles of a triangle measure ${A}° and ${B}°. What is the measure of the third angle?`, deg(C),
        [360 - A - B, A + B, C + 10, C - 10].filter((v) => v > 0).map(deg),
        `The angles of a triangle add up to 180°: 180° ${MINUS} ${A}° ${MINUS} ${B}° = ${C}°.`);
    }
    const V = randInt(10, 70) * 2;
    const base = (180 - V) / 2;
    return q('geo.triangleAngle', GEO, 'Challenge', `The vertex angle of an isosceles triangle measures ${V}°. What is the measure of each base angle?`, deg(base),
      [180 - V, V / 2, base + 10, 360 - V, base - 10].filter((v) => Number.isInteger(v) && v > 0).map(deg),
      `The two base angles are equal and all three angles add up to 180°: (180° ${MINUS} ${V}°) ÷ 2 = ${base}°.`);
  },

  'geo.median': () => {
    const vals = [];
    while (vals.length < 7) {
      const v = randInt(10, 60);
      if (!vals.includes(v)) vals.push(v);
    }
    const sorted = [...vals].sort((x, y) => x - y);
    const med = sorted[3];
    return q('geo.median', GEO, 'Standard', `What is the median of this data set?\n${vals.join(', ')}`, num(med),
      ints(vals[3], vals.reduce((s, v) => s + v, 0) / 7, sorted[6] - sorted[0], sorted[2], sorted[4]),
      `Put the numbers in order: ${sorted.join(', ')}. The middle (4th) number is ${med}.`);
  },
};

/** Which templates feed each section. Templates listed twice come up twice as often. */
export const GENERATORS = {
  [QS]: ['series.arith', 'series.growing', 'series.alternating', 'series.geometric', 'series.squares', 'series.double',
    'compare.abc', 'compare.abc', 'manip.more', 'manip.less', 'manip.sum', 'manip.divided'],
  [MATH]: ['math.linear', 'math.pythagArea', 'math.discount', 'math.ratio', 'math.orderOps', 'math.fraction', 'math.rectangle'],
  [ALG]: ['alg.slope', 'alg.evaluate', 'alg.exponent', 'alg.system', 'alg.twostep'],
  [GEO]: ['geo.cylinder', 'geo.mean', 'geo.similar', 'geo.triangleAngle', 'geo.median'],
};
